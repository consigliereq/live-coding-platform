import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import { Link, useNavigate, useParams } from 'react-router';
import { Logo } from '../components/Logo';
import { api, errorText, freshUserToken, tokens } from '../lib/api';
import { DIFFICULTY, FILE_NAME, initials, LANGUAGE_LABEL, MONACO_LANGUAGE, RUN_STATUS, TEST_STATUS, type Language } from '../lib/labels';
import { CollabEditor, useRemoteCursorStyles } from '../room/CollabEditor';
import { usePeers, useYArray, useYjsRoom, useYMapValue } from '../room/useYjs';

type Role = 'interviewer' | 'candidate';

interface SessionData {
  id: string;
  status: 'SCHEDULED' | 'ACTIVE' | 'FINISHED';
  language: Language;
  candidateName: string | null;
  startedAt: string | null;
  durationMin: number;
  interviewer: { name: string };
  inviteUrl?: string;
  problem: {
    title: string;
    description: string;
    difficulty: string;
    tags: string[];
    timeLimitMs: number;
    templates: { language: Language; starterCode: string }[];
    testCases: { id: string; input: string; expectedOutput: string; isHidden: boolean }[];
    hiddenTestCount: number;
  };
}

interface RunView {
  id: string;
  type: 'run' | 'test';
  status: string;
  stdout: string;
  stderr: string;
  compileOutput?: string | null;
  timeMs: number | null;
  tests?: { testCaseId: string; order: number; hidden: boolean; status: string; timeMs: number; actualOutput?: string; stderr?: string }[];
  summary?: { passed: number; total: number };
  by: string;
  byRole: Role;
  at: number;
}

interface ChatMessage {
  id: string;
  name: string;
  role: Role;
  text: string;
  at: number;
}

const COLORS: Record<Role, string> = { interviewer: '#e3b341', candidate: '#7aa7ff' };

export function Room() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const candidateToken = tokens.candidate(id);
  const role: Role | null = candidateToken ? 'candidate' : tokens.get() ? 'interviewer' : null;

  const getToken = useCallback(
    async () => (role === 'candidate' ? candidateToken : await freshUserToken()),
    [role, candidateToken],
  );

  const [session, setSession] = useState<SessionData | null>(null);
  const [me, setMe] = useState<string>('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!role) return;
    getToken().then(async (token) => {
      try {
        const s = await api<SessionData>(`/sessions/${id}`, { token });
        setSession(s);
        if (role === 'candidate') setMe(s.candidateName ?? 'Кандидат');
        else setMe((await api('/auth/me')).name);
      } catch (e) {
        setError(errorText(e));
      }
    });
  }, [id, role, getToken]);

  if (!role) {
    return (
      <Centered>
        <p>Чтобы войти в комнату, откройте ссылку-приглашение или <Link to="/login">войдите как интервьюер</Link>.</p>
      </Centered>
    );
  }
  if (error) return <Centered><div className="error-box">{error}</div><Link to="/app">← К собеседованиям</Link></Centered>;
  if (!session || !me) return <Centered><span className="muted">Подключаюсь к комнате…</span></Centered>;
  if (session.status === 'FINISHED' && role === 'interviewer') {
    return <Centered><p>Собеседование завершено.</p><Link className="btn btn-primary" to={`/app/sessions/${id}/report`}>Открыть отчёт</Link></Centered>;
  }

  return <RoomView session={session} role={role} me={me} getToken={getToken} onFinished={() => navigate(`/app/sessions/${id}/report`)} />;
}

function Centered({ children }: { children: ReactNode }) {
  return (
    <div style={{ minHeight: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24, textAlign: 'center' }}>
      {children}
    </div>
  );
}

function RoomView({
  session,
  role,
  me,
  getToken,
  onFinished,
}: {
  session: SessionData;
  role: Role;
  me: string;
  getToken: () => Promise<string | null>;
  onFinished: () => void;
}) {
  const isInterviewer = role === 'interviewer';
  const { collab, status, synced } = useYjsRoom(session.id, getToken);
  const notes = useYjsRoom(isInterviewer ? `${session.id}.notes` : null, getToken);

  const doc = collab?.doc;
  const awareness = collab?.provider.awareness;
  const meta = useMemo(() => doc?.getMap<unknown>('meta'), [doc]);
  const code = useMemo(() => doc?.getText('code'), [doc]);
  const chatArr = useMemo(() => doc?.getArray<ChatMessage>('chat'), [doc]);
  const runsArr = useMemo(() => doc?.getArray<RunView>('runs'), [doc]);

  const language = (useYMapValue<Language>(meta, 'language') ?? session.language) as Language;
  const ended = useYMapValue<boolean>(meta, 'ended') ?? false;
  const startedAtShared = useYMapValue<string>(meta, 'startedAt');
  const chat = useYArray(chatArr);
  const sharedRuns = useYArray(runsArr);
  const peers = usePeers(collab?.provider);
  useRemoteCursorStyles(awareness);

  const [tab, setTab] = useState<'problem' | 'tests' | 'notes'>('problem');
  const [consoleTab, setConsoleTab] = useState<'output' | 'tests'>('output');
  const [stdin, setStdin] = useState('');
  const [busy, setBusy] = useState<'run' | 'test' | null>(null);
  const [privateRun, setPrivateRun] = useState<RunView | null>(null);
  const [runError, setRunError] = useState('');

  // кто я в awareness
  useEffect(() => {
    awareness?.setLocalStateField('user', { name: me, color: COLORS[role], role });
  }, [awareness, me, role]);

  // время старта общее для обоих: кандидат знает его из API после входа
  useEffect(() => {
    if (synced && meta && !meta.get('startedAt') && session.startedAt) meta.set('startedAt', session.startedAt);
  }, [synced, meta, session.startedAt]);

  const lastShared = sharedRuns[sharedRuns.length - 1];
  const lastRun = privateRun && (!lastShared || privateRun.at > lastShared.at) ? privateRun : lastShared;
  const peerRunning = peers.find((p) => p.clientId !== awareness?.clientID && p.running);

  const run = async (type: 'run' | 'test') => {
    if (!code) return;
    setBusy(type);
    setRunError('');
    setConsoleTab(type === 'test' ? 'tests' : 'output');
    awareness?.setLocalStateField('running', type);
    try {
      const token = await getToken();
      const r = await api(`/sessions/${session.id}/runs`, {
        token,
        body: { type, code: code.toString(), language, stdin: type === 'run' ? stdin : undefined },
      });
      const view: RunView = { ...r, by: me, byRole: role, at: Date.now() };
      // полный прогон интервьюера со скрытыми тестами кандидату не показываем
      if (isInterviewer && type === 'test') setPrivateRun(view);
      else runsArr?.push([view]);
    } catch (e) {
      setRunError(errorText(e));
    } finally {
      setBusy(null);
      awareness?.setLocalStateField('running', null);
    }
  };

  const changeLanguage = (next: Language) => {
    if (!doc || !code || !meta || next === language) return;
    const current = code.toString().trim();
    const oldTemplate = session.problem.templates.find((t) => t.language === language)?.starterCode.trim() ?? '';
    if (current && current !== oldTemplate && !confirm('Код будет заменён шаблоном нового языка. Продолжить?')) return;
    const template = session.problem.templates.find((t) => t.language === next)?.starterCode ?? '';
    doc.transact(() => {
      meta.set('language', next);
      code.delete(0, code.length);
      code.insert(0, template);
    });
  };

  const finish = async () => {
    if (!confirm('Завершить собеседование? Кандидат больше не сможет редактировать код.')) return;
    try {
      await api(`/sessions/${session.id}/finish`, { body: { finalCode: code?.toString() } });
      onFinished();
    } catch (e) {
      setRunError(errorText(e));
    }
  };

  const sendChat = (text: string) => chatArr?.push([{ id: crypto.randomUUID(), name: me, role, text, at: Date.now() }]);

  const diff = DIFFICULTY[session.problem.difficulty];
  const readOnly = ended;

  return (
    <div className="room">
      <header className="room-header">
        <Logo to={isInterviewer ? '/app' : '#'} />
        <span className="muted">{session.problem.title} · {isInterviewer ? session.candidateName ?? 'Кандидат' : `интервьюер ${session.interviewer.name}`}</span>
        <Timer startedAt={startedAtShared ?? session.startedAt} durationMin={session.durationMin} />
        <span className="spacer" />
        {status !== 'connected' && <span className="chip chip-warning">{status === 'connecting' ? 'Подключение…' : 'Нет связи, переподключаюсь…'}</span>}
        <label style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--muted)' }}>
          Язык
          <select className="select" style={{ width: 'auto', height: 36 }} value={language} disabled={!isInterviewer || readOnly} onChange={(e) => changeLanguage(e.target.value as Language)}>
            {(Object.keys(LANGUAGE_LABEL) as Language[]).map((l) => <option key={l} value={l}>{LANGUAGE_LABEL[l]}</option>)}
          </select>
        </label>
        <button className="btn" onClick={() => run('run')} disabled={!!busy || readOnly || !synced}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="#3fb950" aria-hidden="true"><polygon points="6 4 20 12 6 20" /></svg>
          {busy === 'run' ? 'Выполняется…' : 'Запустить'}
        </button>
        <button className="btn btn-primary" onClick={() => run('test')} disabled={!!busy || readOnly || !synced}>
          {busy === 'test' ? 'Проверяю…' : 'Проверить тестами'}
        </button>
        {isInterviewer && <button className="btn btn-danger" onClick={finish}>Завершить</button>}
      </header>

      <div className="room-body">
        <aside className="room-left">
          <div className="panel-tabs tabs" role="tablist">
            <button role="tab" className={`tab${tab === 'problem' ? ' active' : ''}`} onClick={() => setTab('problem')}>Условие</button>
            <button role="tab" className={`tab${tab === 'tests' ? ' active' : ''}`} onClick={() => setTab('tests')}>Тесты</button>
            {isInterviewer && <button role="tab" className={`tab${tab === 'notes' ? ' active' : ''}`} onClick={() => setTab('notes')}>Заметки</button>}
          </div>
          {tab === 'problem' && (
            <div className="scroll" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <h1 style={{ fontSize: 18 }}>{session.problem.title}</h1>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span className="chip" style={{ color: diff?.color }}>{diff?.label}</span>
                {session.problem.tags.map((t) => <span key={t} className="chip">{t}</span>)}
              </div>
              <div className="markdown"><ReactMarkdown>{session.problem.description}</ReactMarkdown></div>
              <div className="muted" style={{ fontSize: 13 }}>Лимит времени: {session.problem.timeLimitMs} мс на тест</div>
            </div>
          )}
          {tab === 'tests' && (
            <div className="scroll" style={{ padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {session.problem.testCases.map((t, i) => (
                <div key={t.id} className="card" style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <strong style={{ fontSize: 13 }}>Тест {i + 1}</strong>
                    {t.isHidden && <span className="chip chip-purple">скрытый</span>}
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>Ввод</div>
                  <pre className="mono" style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap', maxHeight: 120, overflow: 'auto' }}>{t.input}</pre>
                  <div className="muted" style={{ fontSize: 12 }}>Ожидаемый вывод</div>
                  <pre className="mono" style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap' }}>{t.expectedOutput}</pre>
                </div>
              ))}
              {!isInterviewer && session.problem.hiddenTestCount > 0 && (
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>Ещё {session.problem.hiddenTestCount} скрытых теста проверит интервьюер.</p>
              )}
            </div>
          )}
          {tab === 'notes' && isInterviewer && (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
              <div className="muted" style={{ padding: '8px 16px', fontSize: 12 }}>Видны только вам · сохраняются в отчёт</div>
              {notes.collab ? (
                <CollabEditor text={notes.collab.doc.getText('notes')} awareness={notes.collab.provider.awareness} language="markdown" fontSize={13} />
              ) : (
                <span className="muted" style={{ padding: 16 }}>Загрузка…</span>
              )}
            </div>
          )}
        </aside>

        <main className="room-center">
          <div className="editor-bar">
            <span className="mono" style={{ color: 'var(--text)' }}>{FILE_NAME[language]}</span>
            <span className="spacer" />
            {peerRunning && <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}><span className="dot" style={{ background: 'var(--warning)' }} />{peerRunning.user?.name} запускает код…</span>}
            <span>{synced ? 'Синхронизировано' : 'Синхронизация…'}</span>
          </div>
          {code && awareness && synced ? (
            <CollabEditor text={code} awareness={awareness} language={MONACO_LANGUAGE[language]} readOnly={readOnly} />
          ) : (
            <div className="editor-host muted" style={{ padding: 16 }}>Загружаю код…</div>
          )}
          <ConsolePanel
            tab={consoleTab}
            setTab={setConsoleTab}
            run={lastRun}
            busy={busy}
            error={runError}
            stdin={stdin}
            setStdin={setStdin}
            showHiddenOutput={isInterviewer}
          />
        </main>

        <aside className="room-right">
          <Participants peers={peers} myId={awareness?.clientID} />
          <div className="muted" style={{ fontSize: 12, textAlign: 'center' }}>Видеосвязь появится на следующем этапе</div>
          <Chat messages={chat} onSend={sendChat} disabled={readOnly} />
        </aside>
      </div>

      {ended && !isInterviewer && (
        <div className="overlay">
          <div className="card" style={{ maxWidth: 420, textAlign: 'center', display: 'flex', flexDirection: 'column', gap: 12 }}>
            <h2 style={{ fontSize: 20 }}>Собеседование завершено</h2>
            <p className="muted" style={{ margin: 0 }}>Спасибо! Интервьюер свяжется с вами. Эту вкладку можно закрыть.</p>
          </div>
        </div>
      )}
    </div>
  );
}

function Timer({ startedAt, durationMin }: { startedAt: string | null | undefined; durationMin: number }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const fmt = (ms: number) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  };
  if (!startedAt) return <div className="timer"><span className="dot" style={{ background: 'var(--muted)' }} />ждём кандидата · {durationMin} мин</div>;
  const elapsed = now - new Date(startedAt).getTime();
  const over = elapsed > durationMin * 60_000;
  return (
    <div className="timer" style={over ? { color: 'var(--danger)' } : undefined}>
      <span className="dot" style={over ? { background: 'var(--danger)' } : undefined} />
      {fmt(elapsed)} / {fmt(durationMin * 60_000)}
    </div>
  );
}

function ConsolePanel(props: {
  tab: 'output' | 'tests';
  setTab: (t: 'output' | 'tests') => void;
  run: RunView | undefined | null;
  busy: 'run' | 'test' | null;
  error: string;
  stdin: string;
  setStdin: (s: string) => void;
  showHiddenOutput: boolean;
}) {
  const { tab, setTab, run, busy, error } = props;
  const tests = run?.type === 'test' ? run.tests ?? [] : [];
  const statusColor = run?.status === 'success' ? 'var(--success)' : 'var(--danger)';

  return (
    <section className="console" aria-label="Консоль">
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '6px 12px', borderBottom: '1px solid var(--border)' }}>
        <button className={`tab${tab === 'output' ? ' active' : ''}`} onClick={() => setTab('output')}>Вывод</button>
        <button className={`tab${tab === 'tests' ? ' active' : ''}`} onClick={() => setTab('tests')}>
          Тесты{run?.summary ? ` · ${run.summary.passed} из ${run.summary.total}` : ''}
        </button>
        <span className="spacer" />
        {run && (
          <span className="muted mono" style={{ fontSize: 12 }}>
            {run.by} · {run.timeMs ?? 0} мс
          </span>
        )}
      </div>
      {tab === 'output' ? (
        <div style={{ flex: 1, display: 'flex', minHeight: 0 }}>
          <pre className="console-out mono">
            {busy && <span className="muted">Выполняется в песочнице…{'\n'}</span>}
            {error && <span style={{ color: 'var(--danger)' }}>{error}{'\n'}</span>}
            {!busy && !error && !run && <span className="muted">Нажмите «Запустить», чтобы выполнить код. Ввод для программы — справа.</span>}
            {!busy && run && (
              <>
                <span style={{ color: statusColor }}>{RUN_STATUS[run.status] ?? run.status}{run.type === 'test' ? ' · см. вкладку «Тесты»' : ''}{'\n'}</span>
                {run.compileOutput && run.status === 'compile_error' ? run.compileOutput : run.stdout}
                {run.stderr && run.status !== 'compile_error' && <span style={{ color: 'var(--danger)' }}>{run.stderr}</span>}
              </>
            )}
          </pre>
          <label style={{ width: 220, borderLeft: '1px solid var(--border)', display: 'flex', flexDirection: 'column' }}>
            <span className="muted" style={{ fontSize: 12, padding: '8px 12px 4px' }}>Ввод (stdin)</span>
            <textarea className="mono" value={props.stdin} onChange={(e) => props.setStdin(e.target.value)} style={{ flex: 1, resize: 'none', border: 'none', background: 'transparent', padding: '4px 12px', fontSize: 13, outline: 'none' }} />
          </label>
        </div>
      ) : (
        <div className="test-grid">
          {busy === 'test' && <span className="muted">Прогоняю тесты…</span>}
          {!busy && tests.length === 0 && <span className="muted">Нажмите «Проверить тестами».</span>}
          {!busy &&
            tests.map((t, i) => {
              const s = TEST_STATUS[t.status];
              return (
                <div
                  key={t.testCaseId}
                  className={`test-cell chip ${s.cls}`}
                  style={{ display: 'block', borderRadius: 6 }}
                  title={t.actualOutput !== undefined ? `Вывод:\n${t.actualOutput}${t.stderr ? `\n\nstderr:\n${t.stderr}` : ''}` : 'Вывод скрытого теста не показывается'}
                >
                  {s.mark} {t.hidden ? `Скрытый ${i + 1}` : `Тест ${i + 1}`}
                  <div style={{ fontSize: 11, opacity: 0.85 }}>{s.label} · {t.timeMs} мс</div>
                </div>
              );
            })}
        </div>
      )}
    </section>
  );
}

function Participants({ peers, myId }: { peers: { clientId: number; user?: { name: string; color: string; role: Role } }[]; myId?: number }) {
  // один и тот же человек может открыть несколько вкладок — показываем по имени и роли
  const unique = [...new Map(peers.map((p) => [`${p.user?.role}:${p.user?.name}`, p])).values()];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {unique.map((p) => (
        <div key={p.clientId} className="video-tile" style={{ height: 110 }}>
          <div style={{ width: 52, height: 52, borderRadius: '50%', background: `${p.user!.color}33`, color: p.user!.color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 18 }}>
            {initials(p.user!.name)}
          </div>
          <span className="video-label">
            {p.user!.name}{p.clientId === myId ? ' (вы)' : ''} · {p.user!.role === 'interviewer' ? 'интервьюер' : 'кандидат'}
          </span>
        </div>
      ))}
    </div>
  );
}

function Chat({ messages, onSend, disabled }: { messages: ChatMessage[]; onSend: (text: string) => void; disabled: boolean }) {
  const [text, setText] = useState('');
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [messages.length]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSend(t.slice(0, 2000));
    setText('');
  };
  return (
    <div className="chat">
      <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)', fontWeight: 600, fontSize: 13 }}>Чат</div>
      <div className="chat-log" ref={log}>
        {messages.length === 0 && <span className="muted">Сообщений пока нет</span>}
        {messages.map((m) => (
          <div key={m.id}>
            <span style={{ color: COLORS[m.role], fontWeight: 600 }}>{m.name}</span>{' '}
            <span style={{ color: 'var(--text-2)', whiteSpace: 'pre-wrap' }}>{m.text}</span>
          </div>
        ))}
      </div>
      <form onSubmit={submit} style={{ display: 'flex', padding: 8, borderTop: '1px solid var(--border)' }}>
        <label style={{ flex: 1, display: 'flex' }}>
          <span className="sr-only">Сообщение</span>
          <input className="input" style={{ height: 36 }} placeholder="Сообщение…" value={text} onChange={(e) => setText(e.target.value)} disabled={disabled} />
        </label>
      </form>
    </div>
  );
}

