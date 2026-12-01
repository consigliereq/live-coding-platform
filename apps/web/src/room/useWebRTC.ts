import { useCallback, useEffect, useRef, useState } from 'react';
import { getLocalMedia, loadMediaPrefs } from './media';

export interface MediaState {
  mic: boolean;
  cam: boolean;
  screen: boolean;
}

export interface RemotePeer {
  peerId: string;
  name: string;
  role: 'interviewer' | 'candidate';
  stream: MediaStream | null;
  media: MediaState;
  connection: RTCPeerConnectionState | 'new';
  /** Диагностика: какие кандидаты собраны у нас и получены от собеседника, состояние ICE. */
  debug: { ice: RTCIceConnectionState; local: string[]; remote: string[]; restarts: number };
}

interface PeerConn {
  info: Pick<RemotePeer, 'peerId' | 'name' | 'role'>;
  pc: RTCPeerConnection;
  dc: RTCDataChannel;
  /** Только одна сторона пары создаёт предложения — встречных предложений не бывает. */
  offerer: boolean;
  audio: RTCRtpTransceiver | null;
  video: RTCRtpTransceiver | null;
  pending: RTCIceCandidateInit[];
  localTypes: Set<string>;
  remoteTypes: Set<string>;
  restarts: number;
  watchdog?: ReturnType<typeof setTimeout>;
}

type PeerInfo = Pick<RemotePeer, 'peerId' | 'name' | 'role'>;

type Signal =
  | { type: 'welcome'; peerId: string; peers: PeerInfo[]; iceServers: RTCIceServer[] }
  | { type: 'peer-joined'; peer: PeerInfo }
  | { type: 'peer-left'; peerId: string }
  | { type: 'description'; from: string; payload: RTCSessionDescriptionInit }
  | { type: 'candidate'; from: string; payload: RTCIceCandidateInit | null }
  | { type: 'media-state'; from: string; payload: MediaState };

const wsUrl = (sessionId: string, token: string) =>
  `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws/rooms/${sessionId}?token=${encodeURIComponent(token)}`;

/**
 * Видеосвязь в комнате (WebRTC).
 *
 * Схема без пересогласований: в каждой паре предложение делает одна сторона (offerer) и сразу заводит
 * аудио- и видеоканал (sendrecv). Камера, микрофон и экран подключаются через replaceTrack —
 * описание соединения при этом не меняется, поэтому встречных предложений (glare) не бывает.
 * Сигнальный сервер только пересылает SDP и ICE-кандидаты.
 */
export function useWebRTC(sessionId: string, getToken: () => Promise<string | null>, enabled = true) {
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [media, setMedia] = useState<MediaState>(() => ({ ...loadMediaPrefs(), screen: false }));
  const [mediaError, setMediaError] = useState('');
  const [peers, setPeers] = useState<RemotePeer[]>([]);
  const [signalStatus, setSignalStatus] = useState<'connecting' | 'connected' | 'closed'>('connecting');

  const conns = useRef(new Map<string, PeerConn>());
  const remote = useRef(new Map<string, RemotePeer>());
  const ws = useRef<WebSocket | null>(null);
  const myId = useRef('');
  const iceServers = useRef<RTCIceServer[]>([]);
  const local = useRef<MediaStream | null>(null);
  const cameraTrack = useRef<MediaStreamTrack | null>(null);
  const screenTrack = useRef<MediaStreamTrack | null>(null);
  const mediaRef = useRef(media);
  mediaRef.current = media;

  const publish = () => setPeers([...remote.current.values()]);
  const updatePeer = (id: string, patch: Partial<RemotePeer>) => {
    const p = remote.current.get(id);
    if (!p) return;
    remote.current.set(id, { ...p, ...patch });
    publish();
  };
  const debugOf = (c: PeerConn): RemotePeer['debug'] => ({
    ice: c.pc.iceConnectionState,
    local: [...c.localTypes],
    remote: [...c.remoteTypes],
    restarts: c.restarts,
  });

  const send = (msg: object) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(msg));
  };

  const currentVideo = () => screenTrack.current ?? cameraTrack.current;
  const currentAudio = () => local.current?.getAudioTracks()[0] ?? null;

  /** Подключить текущие треки к каналам соединения (без пересогласования). */
  const attachTracks = (c: PeerConn) => {
    void c.audio?.sender.replaceTrack(currentAudio());
    void c.video?.sender.replaceTrack(currentVideo());
  };

  const closePeer = (id: string) => {
    const c = conns.current.get(id);
    if (c?.watchdog) clearTimeout(c.watchdog);
    c?.pc.close();
    conns.current.delete(id);
    remote.current.delete(id);
    publish();
  };

  const createPeer = (info: PeerInfo) => {
    closePeer(info.peerId);
    // ?relay=1 в адресе — только через TURN (проверка сценария «прямое соединение невозможно»)
    const relayOnly = new URLSearchParams(location.search).has('relay');
    const pc = new RTCPeerConnection({ iceServers: iceServers.current, iceTransportPolicy: relayOnly ? 'relay' : 'all' });
    const dc = pc.createDataChannel('ctl', { negotiated: true, id: 0 });
    const offerer = myId.current < info.peerId;
    const conn: PeerConn = {
      info,
      pc,
      dc,
      offerer,
      audio: null,
      video: null,
      pending: [],
      localTypes: new Set(),
      remoteTypes: new Set(),
      restarts: 0,
    };
    conns.current.set(info.peerId, conn);
    remote.current.set(info.peerId, {
      ...info,
      stream: new MediaStream(),
      media: { mic: false, cam: false, screen: false },
      connection: 'new',
      debug: { ice: 'new', local: [], remote: [], restarts: 0 },
    });
    publish();

    if (offerer) {
      conn.audio = pc.addTransceiver('audio', { direction: 'sendrecv' });
      conn.video = pc.addTransceiver('video', { direction: 'sendrecv' });
      attachTracks(conn);
    }

    pc.onnegotiationneeded = async () => {
      if (!conn.offerer) return; // отвечающая сторона никогда не инициирует согласование
      try {
        await pc.setLocalDescription();
        send({ type: 'description', to: info.peerId, payload: pc.localDescription });
      } catch (e) {
        console.warn('[rtc] offer', e);
      }
    };
    pc.onicecandidate = ({ candidate }) => {
      if (candidate?.type) {
        conn.localTypes.add(candidate.type);
        updatePeer(info.peerId, { debug: debugOf(conn) });
      }
      send({ type: 'candidate', to: info.peerId, payload: candidate });
    };
    pc.oniceconnectionstatechange = () => updatePeer(info.peerId, { debug: debugOf(conn) });
    pc.ontrack = ({ track }) => {
      const stream = remote.current.get(info.peerId)?.stream ?? new MediaStream();
      stream.getTracks().filter((t) => t.kind === track.kind && t !== track).forEach((t) => stream.removeTrack(t));
      if (!stream.getTracks().includes(track)) stream.addTrack(track);
      updatePeer(info.peerId, { stream: new MediaStream(stream.getTracks()) });
    };
    pc.onconnectionstatechange = () => {
      updatePeer(info.peerId, { connection: pc.connectionState, debug: debugOf(conn) });
      if (pc.connectionState === 'connected') conn.restarts = 0;
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') armWatchdog();
    };
    dc.onopen = () => dc.send(JSON.stringify({ type: 'media-state', payload: mediaRef.current }));
    dc.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg.type === 'media-state') updatePeer(info.peerId, { media: msg.payload });
      } catch {
        /* игнорируем мусор */
      }
    };

    // если за 8 секунд не соединились — offerer перезапускает ICE
    const armWatchdog = () => {
      if (conn.watchdog) clearTimeout(conn.watchdog);
      conn.watchdog = setTimeout(() => {
        if (pc.connectionState === 'connected' || pc.signalingState === 'closed') return;
        if (conn.offerer && conn.restarts < 5) {
          conn.restarts++;
          pc.restartIce();
          updatePeer(info.peerId, { debug: debugOf(conn) });
        }
        armWatchdog();
      }, 8000);
    };
    armWatchdog();
    return conn;
  };

  const onSignal = async (msg: Signal) => {
    switch (msg.type) {
      case 'welcome':
        myId.current = msg.peerId;
        iceServers.current = msg.iceServers;
        (window as unknown as { __lcpIce?: RTCIceServer[] }).__lcpIce = msg.iceServers;
        [...conns.current.keys()].forEach(closePeer);
        msg.peers.forEach((p) => createPeer(p));
        return;
      case 'peer-joined':
        createPeer(msg.peer);
        return;
      case 'peer-left':
        closePeer(msg.peerId);
        return;
      case 'media-state':
        updatePeer(msg.from, { media: msg.payload });
        return;
      case 'description': {
        const c = conns.current.get(msg.from);
        if (!c) return;
        const desc = msg.payload;
        // у offerer'а встречных предложений быть не может; на всякий случай игнорируем чужие offer
        if (c.offerer && desc.type === 'offer') return;
        await c.pc.setRemoteDescription(desc);
        if (desc.type === 'offer') {
          // каналы из предложения делаем двусторонними и подключаем свои треки — до ответа
          for (const t of c.pc.getTransceivers()) {
            const kind = t.receiver.track.kind;
            if (kind === 'audio' && !c.audio) c.audio = t;
            if (kind === 'video' && !c.video) c.video = t;
            if (t.direction !== 'sendrecv') t.direction = 'sendrecv';
          }
          attachTracks(c);
          await c.pc.setLocalDescription();
          send({ type: 'description', to: msg.from, payload: c.pc.localDescription });
        }
        for (const cand of c.pending.splice(0)) {
          await c.pc.addIceCandidate(cand).catch(() => undefined);
        }
        return;
      }
      case 'candidate': {
        const c = conns.current.get(msg.from);
        if (!c) return;
        const cand = msg.payload;
        const type = cand?.candidate ? / typ (\w+)/.exec(cand.candidate)?.[1] : undefined;
        if (type) {
          c.remoteTypes.add(type);
          updatePeer(msg.from, { debug: debugOf(c) });
        }
        // кандидаты, пришедшие раньше описания, не теряем
        if (!c.pc.remoteDescription) {
          if (cand) c.pending.push(cand);
          return;
        }
        await c.pc.addIceCandidate(cand ?? undefined).catch((e) => console.warn('[rtc] ice', e));
      }
    }
  };

  // камера и микрофон
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    getLocalMedia().then(({ stream, error }) => {
      if (cancelled) {
        stream?.getTracks().forEach((t) => t.stop());
        return;
      }
      if (error) setMediaError(error);
      if (stream) {
        const prefs = mediaRef.current;
        stream.getAudioTracks().forEach((t) => (t.enabled = prefs.mic));
        stream.getVideoTracks().forEach((t) => (t.enabled = prefs.cam));
        cameraTrack.current = stream.getVideoTracks()[0] ?? null;
      }
      setMedia((m) => ({
        ...m,
        mic: m.mic && !!stream?.getAudioTracks().length,
        cam: m.cam && !!stream?.getVideoTracks().length,
      }));
      local.current = stream;
      setLocalStream(stream);
      // соединения уже есть — просто подставляем треки в готовые каналы
      conns.current.forEach(attachTracks);
    });
    return () => {
      cancelled = true;
      local.current?.getTracks().forEach((t) => t.stop());
      screenTrack.current?.stop();
    };
  }, [enabled]);

  // сигнальный канал с переподключением
  useEffect(() => {
    if (!enabled) return;
    let stopped = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const connect = async () => {
      const token = await getToken();
      if (stopped || !token) return;
      setSignalStatus('connecting');
      const socket = new WebSocket(wsUrl(sessionId, token));
      ws.current = socket;
      socket.onopen = () => setSignalStatus('connected');
      socket.onmessage = (e) => {
        let msg: Signal;
        try {
          msg = JSON.parse(e.data);
        } catch {
          return;
        }
        onSignal(msg).catch((err) => console.error('[rtc] сигнал', msg.type, err));
      };
      socket.onclose = (e) => {
        if (ws.current === socket) ws.current = null;
        setSignalStatus('closed');
        if (!stopped && e.code !== 4000) retry = setTimeout(connect, 2000);
      };
    };
    void connect();
    return () => {
      stopped = true;
      if (retry) clearTimeout(retry);
      ws.current?.close();
      [...conns.current.keys()].forEach(closePeer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId, enabled]);

  // состояние микрофона/камеры/экрана сообщаем собеседникам
  useEffect(() => {
    const state = mediaRef.current;
    conns.current.forEach((c) => c.dc.readyState === 'open' && c.dc.send(JSON.stringify({ type: 'media-state', payload: state })));
    send({ type: 'media-state', payload: state });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [media]);

  const toggleMic = useCallback(() => {
    const track = local.current?.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    setMedia((m) => ({ ...m, mic: track.enabled }));
  }, []);

  const toggleCam = useCallback(() => {
    const track = cameraTrack.current;
    if (!track) return;
    track.enabled = !track.enabled;
    setMedia((m) => ({ ...m, cam: track.enabled }));
  }, []);

  const toggleScreen = useCallback(async () => {
    if (screenTrack.current) {
      screenTrack.current.stop();
      screenTrack.current = null;
      conns.current.forEach(attachTracks);
      setMedia((m) => ({ ...m, screen: false }));
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 15 }, audio: false });
      const track = display.getVideoTracks()[0];
      screenTrack.current = track;
      track.onended = () => {
        if (screenTrack.current === track) void toggleScreen();
      };
      conns.current.forEach(attachTracks);
      setMedia((m) => ({ ...m, screen: true }));
    } catch {
      /* пользователь отменил выбор экрана */
    }
  }, []);

  // для отладки в консоли браузера: await __lcpRtc()
  useEffect(() => {
    (window as unknown as { __lcpRtc?: () => Promise<unknown> }).__lcpRtc = () =>
      Promise.all(
        [...conns.current.values()].map(async (c) => {
          let path = '';
          const stats = await c.pc.getStats();
          stats.forEach((r) => {
            if (r.type === 'candidate-pair' && r.nominated && r.state === 'succeeded') {
              path = stats.get(r.localCandidateId)?.candidateType ?? '';
            }
          });
          return {
            peer: c.info.name,
            offerer: c.offerer,
            state: c.pc.connectionState,
            ice: c.pc.iceConnectionState,
            signaling: c.pc.signalingState,
            dc: c.dc.readyState,
            sending: c.pc.getSenders().map((s) => s.track?.kind).filter(Boolean),
            receiving: c.pc.getReceivers().filter((r) => r.track.readyState === 'live').map((r) => r.track.kind),
            path,
          };
        }),
      );
  }, []);

  return {
    localStream,
    media,
    mediaError,
    peers,
    signalStatus,
    toggleMic,
    toggleCam,
    toggleScreen,
  };
}
