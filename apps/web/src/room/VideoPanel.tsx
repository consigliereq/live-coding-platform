import { useEffect, useRef } from 'react';
import { initials } from '../lib/labels';
import type { MediaState, RemotePeer } from './useWebRTC';

const ROLE_COLOR = { interviewer: '#e3b341', candidate: '#7aa7ff' } as const;

function Video({ stream, muted, mirrored }: { stream: MediaStream | null; muted?: boolean; mirrored?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream;
  }, [stream]);
  return <video ref={ref} autoPlay playsInline muted={muted} style={mirrored ? { transform: 'scaleX(-1)' } : undefined} />;
}

function Tile(props: {
  name: string;
  role: 'interviewer' | 'candidate';
  stream: MediaStream | null;
  media: MediaState;
  isMe?: boolean;
  status?: string;
  debug?: string;
  large?: boolean;
}) {
  const { name, role, stream, media, isMe, status, debug, large } = props;
  const showVideo = !!stream && (media.cam || media.screen) && stream.getVideoTracks().length > 0;
  const color = ROLE_COLOR[role];
  return (
    <div className="video-tile" style={{ height: large ? 180 : 130 }}>
      {stream && <div style={{ display: showVideo ? 'contents' : 'none' }}><Video stream={stream} muted={isMe} mirrored={isMe && !media.screen} /></div>}
      {/* звук собеседника играет, даже если его камера выключена */}
      {!showVideo && stream && !isMe && <audio ref={(el) => { if (el && el.srcObject !== stream) el.srcObject = stream; }} autoPlay />}
      {!showVideo && (
        <div style={{ width: large ? 64 : 52, height: large ? 64 : 52, borderRadius: '50%', background: `${color}33`, color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: large ? 22 : 18 }}>
          {initials(name)}
        </div>
      )}
      <span className="video-label" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {!media.mic && <MicOffIcon />}
        {name}{isMe ? ' (вы)' : ''} · {role === 'interviewer' ? 'интервьюер' : 'кандидат'}
        {media.screen && ' · экран'}
      </span>
      {status && <span className="chip chip-warning" style={{ position: 'absolute', top: 8, right: 8 }}>{status}</span>}
      {status && debug && (
        <span className="mono" style={{ position: 'absolute', top: 34, right: 8, left: 8, fontSize: 10, color: 'var(--muted)', textAlign: 'right' }}>{debug}</span>
      )}
    </div>
  );
}

const CONNECTION_LABEL: Record<string, string | undefined> = {
  new: 'соединяемся…',
  connecting: 'соединяемся…',
  disconnected: 'связь прервалась',
  failed: 'нет соединения',
};

export function VideoPanel(props: {
  me: { name: string; role: 'interviewer' | 'candidate' };
  localStream: MediaStream | null;
  media: MediaState;
  mediaError: string;
  peers: RemotePeer[];
  onToggleMic: () => void;
  onToggleCam: () => void;
  onToggleScreen: () => void;
}) {
  const { me, localStream, media, mediaError, peers } = props;
  const hasAudio = !!localStream?.getAudioTracks().length;
  const hasVideo = !!localStream?.getVideoTracks().length;
  const canShare = !!navigator.mediaDevices?.getDisplayMedia;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {peers.length === 0 && (
        <div className="video-tile muted" style={{ height: 130, fontSize: 13, padding: 16, textAlign: 'center' }}>
          {me.role === 'interviewer' ? 'Кандидат ещё не подключился' : 'Ждём интервьюера…'}
        </div>
      )}
      {peers.map((p) => (
        <Tile
          key={p.peerId}
          name={p.name}
          role={p.role}
          stream={p.stream}
          media={p.media}
          status={CONNECTION_LABEL[p.connection]}
          debug={`ice: ${p.debug.ice} · наши: ${p.debug.local.join(',') || '—'} · их: ${p.debug.remote.join(',') || '—'}${p.debug.restarts ? ` · перезапусков: ${p.debug.restarts}` : ''}`}
          large
        />
      ))}
      <Tile name={me.name} role={me.role} stream={localStream} media={media} isMe />
      <div style={{ display: 'flex', gap: 8, justifyContent: 'center' }}>
        <button className="btn btn-icon" onClick={props.onToggleMic} disabled={!hasAudio} aria-pressed={!media.mic} aria-label={media.mic ? 'Выключить микрофон' : 'Включить микрофон'} title={media.mic ? 'Выключить микрофон' : 'Включить микрофон'} style={!media.mic ? { background: 'var(--danger-bg)', borderColor: '#5a2a2a' } : undefined}>
          {media.mic ? <MicIcon /> : <MicOffIcon size={18} />}
        </button>
        <button className="btn btn-icon" onClick={props.onToggleCam} disabled={!hasVideo} aria-pressed={!media.cam} aria-label={media.cam ? 'Выключить камеру' : 'Включить камеру'} title={media.cam ? 'Выключить камеру' : 'Включить камеру'} style={!media.cam ? { background: 'var(--danger-bg)', borderColor: '#5a2a2a' } : undefined}>
          <CamIcon off={!media.cam} />
        </button>
        <button className="btn btn-icon" onClick={props.onToggleScreen} disabled={!canShare} aria-pressed={media.screen} aria-label={media.screen ? 'Остановить показ экрана' : 'Показать экран'} title={media.screen ? 'Остановить показ экрана' : 'Показать экран'} style={media.screen ? { background: 'var(--info-bg)', borderColor: 'var(--accent)' } : undefined}>
          <ScreenIcon />
        </button>
      </div>
      {mediaError && <div className="muted" style={{ fontSize: 12, textAlign: 'center' }}>{mediaError}</div>}
    </div>
  );
}

function MicIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0" /><line x1="12" y1="17" x2="12" y2="22" />
    </svg>
  );
}
function MicOffIcon({ size = 12 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#ff7b72" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <rect x="9" y="2" width="6" height="12" rx="3" /><path d="M5 10a7 7 0 0 0 14 0" /><line x1="3" y1="3" x2="21" y2="21" />
    </svg>
  );
}
function CamIcon({ off }: { off: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={off ? '#ff7b72' : 'currentColor'} strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <rect x="2" y="6" width="14" height="12" rx="2" /><polygon points="22 8 16 12 22 16" />{off && <line x1="2" y1="3" x2="22" y2="21" />}
    </svg>
  );
}
function ScreenIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <rect x="2" y="4" width="20" height="13" rx="2" /><line x1="8" y1="21" x2="16" y2="21" />
    </svg>
  );
}
