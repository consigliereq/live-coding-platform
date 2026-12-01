// Настройки камеры и микрофона, выбранные в лобби, переносятся в комнату.
const KEY = 'lcp.media';

export interface MediaPrefs {
  mic: boolean;
  cam: boolean;
}

export function loadMediaPrefs(): MediaPrefs {
  try {
    return { mic: true, cam: true, ...JSON.parse(sessionStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { mic: true, cam: true };
  }
}

export function saveMediaPrefs(p: MediaPrefs) {
  sessionStorage.setItem(KEY, JSON.stringify(p));
}

/** Камера и микрофон; если чего-то нет или доступ запрещён — пробуем по отдельности. */
/** ?fakemedia=1 — синтетические камера и микрофон (для автотестов и браузеров без устройств). */
function fakeMedia(): MediaStream {
  const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 240 });
  const ctx = canvas.getContext('2d')!;
  let frame = 0;
  setInterval(() => {
    frame++;
    ctx.fillStyle = `hsl(${frame % 360} 60% 35%)`;
    ctx.fillRect(0, 0, 320, 240);
    ctx.fillStyle = '#fff';
    ctx.font = '28px sans-serif';
    ctx.fillText(`fake ${frame}`, 20, 130);
  }, 100);
  const video = canvas.captureStream(10).getVideoTracks()[0];
  const audioCtx = new AudioContext();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  gain.gain.value = 0.01;
  const dest = audioCtx.createMediaStreamDestination();
  osc.connect(gain).connect(dest);
  osc.start();
  return new MediaStream([video, dest.stream.getAudioTracks()[0]]);
}

export async function getLocalMedia(): Promise<{ stream: MediaStream | null; error?: string }> {
  const q = new URLSearchParams(location.search);
  if (q.has('fakemedia')) {
    // &mediadelay=мс — имитация медленного старта камеры
    await new Promise((r) => setTimeout(r, Number(q.get('mediadelay') ?? 0)));
    return { stream: fakeMedia() };
  }
  if (!navigator.mediaDevices?.getUserMedia) {
    return { stream: null, error: 'Браузер не даёт доступ к камере (нужен https или localhost)' };
  }
  const video = { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24 } };
  try {
    return { stream: await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video }) };
  } catch (first) {
    for (const constraints of [{ audio: true }, { video }] as MediaStreamConstraints[]) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        return { stream, error: constraints.audio ? 'Камера недоступна' : 'Микрофон недоступен' };
      } catch {
        /* пробуем следующий вариант */
      }
    }
    const name = (first as DOMException)?.name;
    return {
      stream: null,
      error: name === 'NotAllowedError' ? 'Доступ к камере и микрофону запрещён в браузере' : 'Камера и микрофон не найдены',
    };
  }
}
