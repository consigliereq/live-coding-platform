import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Logo } from '../components/Logo';
import { api, errorText, tokens } from '../lib/api';
import { formatDateTime, initials, LANGUAGE_LABEL, type Language } from '../lib/labels';
import { getLocalMedia, loadMediaPrefs, saveMediaPrefs } from '../room/media';

interface Preview {
  id: string;
  status: string;
  language: Language;
  candidateName: string | null;
  startsAt: string | null;
  durationMin: number;
  interviewerName: string;
  problemTitle: string;
}

export function Join() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const [preview, setPreview] = useState<Preview | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [prefs, setPrefs] = useState(loadMediaPrefs);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [mediaError, setMediaError] = useState('');
  const video = useRef<HTMLVideoElement>(null);

  // предпросмотр камеры; потоки останавливаем при уходе со страницы — в комнате они запросятся заново
  useEffect(() => {
    let s: MediaStream | null = null;
    let cancelled = false;
    getLocalMedia().then(({ stream: got, error }) => {
      if (cancelled) return got?.getTracks().forEach((t) => t.stop());
      s = got;
      setStream(got);
      if (error) setMediaError(error);
    });
    return () => {
      cancelled = true;
      s?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (video.current) video.current.srcObject = stream;
    stream?.getAudioTracks().forEach((t) => (t.enabled = prefs.mic));
    stream?.getVideoTracks().forEach((t) => (t.enabled = prefs.cam));
    saveMediaPrefs(prefs);
  }, [stream, prefs]);

  useEffect(() => {
    api<Preview>(`/sessions/invite/${token}`, { token: null })
      .then((p) => {
        setPreview(p);
        setName(p.candidateName ?? '');
      })
      .catch((e) => setError(errorText(e)));
  }, [token]);

  const join = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const r = await api<{ accessToken: string; sessionId: string }>(`/sessions/invite/${token}/join`, {
        body: { name: name.trim() || undefined },
        token: null,
      });
      tokens.setCandidate(r.sessionId, r.accessToken);
      navigate(`/room/${r.sessionId}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <div style={{ minHeight: '100%', display: 'flex', flexDirection: 'column' }}>
      <header style={{ padding: '16px 32px', borderBottom: '1px solid var(--border)' }}>
        <Logo to={`/j/${token}`} />
      </header>
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '48px 24px' }}>
        {!preview ? (
          <div style={{ maxWidth: 420, textAlign: 'center' }}>
            {error ? <div className="error-box">{error}</div> : <span className="muted">Загружаю приглашение…</span>}
          </div>
        ) : (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 48, alignItems: 'center', justifyContent: 'center', width: '100%' }}>
          <div style={{ flex: '1 1 480px', maxWidth: 640, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="video-tile" style={{ aspectRatio: '16 / 10', border: '1px solid var(--border)' }}>
              <video ref={video} autoPlay playsInline muted style={{ transform: 'scaleX(-1)', display: stream?.getVideoTracks().length && prefs.cam ? 'block' : 'none' }} />
              {!(stream?.getVideoTracks().length && prefs.cam) && (
                <div style={{ width: 96, height: 96, borderRadius: '50%', background: 'var(--info-bg)', color: 'var(--link)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 32 }}>
                  {initials(name || 'Вы')}
                </div>
              )}
              <span className="video-label" style={{ top: 12, bottom: 'auto' }}>Предпросмотр камеры</span>
            </div>
            <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
              <button type="button" className="btn" disabled={!stream?.getAudioTracks().length} onClick={() => setPrefs({ ...prefs, mic: !prefs.mic })} aria-pressed={!prefs.mic}>
                {prefs.mic ? 'Микрофон включён' : 'Микрофон выключен'}
              </button>
              <button type="button" className="btn" disabled={!stream?.getVideoTracks().length} onClick={() => setPrefs({ ...prefs, cam: !prefs.cam })} aria-pressed={!prefs.cam}>
                {prefs.cam ? 'Камера включена' : 'Камера выключена'}
              </button>
            </div>
            {mediaError && <p className="muted" style={{ margin: 0, textAlign: 'center', fontSize: 13 }}>{mediaError}. Можно войти и без неё.</p>}
          </div>
          <form onSubmit={join} style={{ flex: '1 1 360px', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 20 }}>
            <div>
              <div className="muted" style={{ marginBottom: 6 }}>Вас пригласили на собеседование</div>
              <h1 style={{ fontSize: 28, lineHeight: 1.2 }}>{preview.problemTitle}</h1>
            </div>
            <dl className="card" style={{ margin: 0, display: 'grid', gridTemplateColumns: 'auto minmax(0, 1fr)', gap: '10px 16px' }}>
              <dt className="muted">Интервьюер</dt><dd style={{ margin: 0 }}>{preview.interviewerName}</dd>
              <dt className="muted">Начало</dt><dd style={{ margin: 0 }}>{preview.startsAt ? formatDateTime(preview.startsAt) : 'В любое время'}</dd>
              <dt className="muted">Длительность</dt><dd style={{ margin: 0 }}>{preview.durationMin} минут</dd>
              <dt className="muted">Язык</dt><dd style={{ margin: 0 }}>{LANGUAGE_LABEL[preview.language]}</dd>
            </dl>
            <label className="field">Ваше имя
              <input className="input" required value={name} onChange={(e) => setName(e.target.value)} style={{ height: 44 }} />
            </label>
            {error && <div className="error-box">{error}</div>}
            <button className="btn btn-primary" disabled={busy} style={{ height: 48, fontSize: 15 }}>{busy ? 'Вхожу…' : 'Войти в комнату'}</button>
            <p className="muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>
              Видео передаётся напрямую между участниками и не записывается.
            </p>
          </form>
          </div>
        )}
      </div>
    </div>
  );
}
