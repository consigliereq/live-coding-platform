import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router';
import { Logo } from '../components/Logo';
import { api, errorText, tokens } from '../lib/api';
import { formatDateTime, LANGUAGE_LABEL, type Language } from '../lib/labels';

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
          <form onSubmit={join} style={{ width: '100%', maxWidth: 420, display: 'flex', flexDirection: 'column', gap: 20 }}>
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
              В комнате будут общий редактор кода и видеосвязь. Доступ к камере и микрофону браузер спросит при входе.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
