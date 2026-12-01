import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { Shell } from '../components/Shell';
import { api, errorText } from '../lib/api';
import { DECISION, formatDateTime, LANGUAGE_LABEL, SESSION_STATUS, type Language } from '../lib/labels';

interface SessionRow {
  id: string;
  status: 'SCHEDULED' | 'ACTIVE' | 'FINISHED';
  language: Language;
  candidateName: string | null;
  candidateEmail: string | null;
  startsAt: string | null;
  startedAt: string | null;
  problem: { id: string; title: string };
  interviewer: { name: string };
  feedback: { decision: string | null; score: number | null } | null;
}

interface ProblemRow {
  id: string;
  title: string;
  templates: { language: Language }[];
}

const FILTERS = [
  { value: '', label: 'Все' },
  { value: 'SCHEDULED', label: 'Запланированы' },
  { value: 'ACTIVE', label: 'Идут сейчас' },
  { value: 'FINISHED', label: 'Завершены' },
];

export function Dashboard() {
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const load = () =>
    api<SessionRow[]>(`/sessions${filter ? `?status=${filter}` : ''}`)
      .then(setSessions)
      .catch((e) => setError(errorText(e)));

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter]);

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (sessions ?? []).filter((s) => !q || (s.candidateName ?? '').toLowerCase().includes(q) || s.problem.title.toLowerCase().includes(q));
  }, [sessions, search]);

  return (
    <Shell aside={<CreatePanel onCreated={load} />}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
        <h1 style={{ fontSize: 24 }}>Собеседования</h1>
        <span className="spacer" />
        <label>
          <span className="sr-only">Поиск</span>
          <input className="input" style={{ width: 260 }} placeholder="Поиск по кандидату или задаче…" value={search} onChange={(e) => setSearch(e.target.value)} />
        </label>
      </div>

      <div className="tabs" role="tablist">
        {FILTERS.map((f) => (
          <button key={f.value} role="tab" aria-selected={filter === f.value} className={`tab${filter === f.value ? ' active' : ''}`} onClick={() => setFilter(f.value)}>
            {f.label}
          </button>
        ))}
      </div>

      {error && <div className="error-box">{error}</div>}

      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th>Кандидат</th>
              <th>Задача</th>
              <th>Язык</th>
              <th>Дата</th>
              <th>Статус</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {sessions === null && (
              <tr><td colSpan={6} className="muted">Загрузка…</td></tr>
            )}
            {sessions !== null && shown.length === 0 && (
              <tr><td colSpan={6} className="muted">Пока нет собеседований. Создайте первое справа.</td></tr>
            )}
            {shown.map((s) => {
              const st = SESSION_STATUS[s.status];
              const decision = s.feedback?.decision ? DECISION[s.feedback.decision] : null;
              return (
                <tr key={s.id}>
                  <td style={{ fontWeight: 500 }}>
                    {s.candidateName ?? <span className="muted">Без имени</span>}
                    {s.candidateEmail && <div className="muted" style={{ fontSize: 12, fontWeight: 400 }}>{s.candidateEmail}</div>}
                  </td>
                  <td style={{ color: 'var(--text-2)' }}>{s.problem.title}</td>
                  <td style={{ color: 'var(--text-2)' }}>{LANGUAGE_LABEL[s.language]}</td>
                  <td className="mono muted" style={{ fontSize: 13 }}>{formatDateTime(s.startsAt ?? s.startedAt)}</td>
                  <td>
                    <span className={`chip ${st.chip}`}>{st.label}</span>
                    {decision && <div style={{ fontSize: 12, marginTop: 6, color: decision.color }}>{decision.label}</div>}
                  </td>
                  <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    {s.status === 'FINISHED' ? (
                      <Link to={`/app/sessions/${s.id}/report`}>Отчёт</Link>
                    ) : (
                      <Link to={`/room/${s.id}`}>Войти в комнату</Link>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}

function CreatePanel({ onCreated }: { onCreated: () => void }) {
  const [problems, setProblems] = useState<ProblemRow[]>([]);
  const [problemId, setProblemId] = useState('');
  const [language, setLanguage] = useState<Language>('python');
  const [startsAt, setStartsAt] = useState('');
  const [duration, setDuration] = useState(60);
  const [candidateName, setCandidateName] = useState('');
  const [candidateEmail, setCandidateEmail] = useState('');
  const [created, setCreated] = useState<{ id: string; inviteUrl: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<ProblemRow[]>('/problems').then((p) => {
      setProblems(p);
      if (p[0]) setProblemId(p[0].id);
    });
  }, []);

  const languages = problems.find((p) => p.id === problemId)?.templates.map((t) => t.language) ?? [];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const s = await api<{ id: string; inviteUrl: string }>('/sessions', {
        body: {
          problemId,
          language,
          durationMin: duration,
          candidateName: candidateName || undefined,
          candidateEmail: candidateEmail || undefined,
          startsAt: startsAt ? new Date(startsAt).toISOString() : undefined,
        },
      });
      setCreated(s);
      setCopied(false);
      onCreated();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside style={{ flex: '1 1 320px', maxWidth: 380, borderLeft: '1px solid var(--border)', background: 'var(--panel)', padding: '28px 24px' }}>
      <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <h2 style={{ fontSize: 18 }}>Новое собеседование</h2>
        {problems.length === 0 ? (
          <p className="muted" style={{ margin: 0 }}>Сначала добавьте задачу в <Link to="/app/problems">банк задач</Link>.</p>
        ) : (
          <>
            <label className="field">Задача
              <select className="select" value={problemId} onChange={(e) => setProblemId(e.target.value)}>
                {problems.map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
              </select>
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 12 }}>
              <label className="field">Язык
                <select className="select" value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
                  {(Object.keys(LANGUAGE_LABEL) as Language[]).map((l) => (
                    <option key={l} value={l}>{LANGUAGE_LABEL[l]}{languages.length && !languages.includes(l) ? ' (без шаблона)' : ''}</option>
                  ))}
                </select>
              </label>
              <label className="field">Минут
                <input className="input" type="number" min={15} max={240} step={15} value={duration} onChange={(e) => setDuration(Number(e.target.value))} />
              </label>
            </div>
            <label className="field">Дата и время
              <input className="input" type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
            </label>
            <label className="field">Имя кандидата
              <input className="input" value={candidateName} onChange={(e) => setCandidateName(e.target.value)} />
            </label>
            <label className="field">Email кандидата
              <input className="input" type="email" placeholder="candidate@mail.com" value={candidateEmail} onChange={(e) => setCandidateEmail(e.target.value)} />
            </label>
            {error && <div className="error-box">{error}</div>}
            <button className="btn btn-primary" disabled={busy || !problemId} style={{ height: 44 }}>{busy ? 'Создаю…' : 'Создать комнату'}</button>
          </>
        )}
      </form>

      {created && (
        <div style={{ marginTop: 16, padding: 14, borderRadius: 10, border: '1px dashed #2f3a4f', display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="muted" style={{ fontSize: 13 }}>Ссылка для кандидата · действует 24 часа</div>
          <div style={{ display: 'flex', gap: 8 }}>
            <code style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', padding: 10, borderRadius: 6, background: 'var(--bg)', fontSize: 12 }}>{created.inviteUrl}</code>
            <button
              type="button"
              className="btn btn-sm"
              style={{ height: 38 }}
              onClick={() => navigator.clipboard.writeText(created.inviteUrl).then(() => setCopied(true))}
            >
              {copied ? 'Скопировано' : 'Копировать'}
            </button>
          </div>
          <Link to={`/room/${created.id}`} className="btn btn-sm">Войти в комнату</Link>
        </div>
      )}
    </aside>
  );
}
