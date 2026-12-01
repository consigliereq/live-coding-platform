import { useEffect, useState } from 'react';
import { Shell } from '../components/Shell';
import { api, errorText } from '../lib/api';
import { DIFFICULTY, LANGUAGE_LABEL, type Language } from '../lib/labels';

interface ProblemRow {
  id: string;
  title: string;
  difficulty: string;
  tags: string[];
  templates: { language: Language }[];
  _count: { testCases: number };
}

interface TestCase {
  input: string;
  expectedOutput: string;
  isHidden: boolean;
}

interface ProblemForm {
  id?: string;
  title: string;
  description: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD';
  tags: string;
  timeLimitMs: number;
  memoryLimitMb: number;
  templates: Partial<Record<Language, string>>;
  testCases: TestCase[];
}

const EMPTY: ProblemForm = {
  title: '',
  description: '',
  difficulty: 'EASY',
  tags: '',
  timeLimitMs: 2000,
  memoryLimitMb: 256,
  templates: { python: '' },
  testCases: [{ input: '', expectedOutput: '', isHidden: false }],
};

const LANGS = Object.keys(LANGUAGE_LABEL) as Language[];

export function Problems() {
  const [list, setList] = useState<ProblemRow[]>([]);
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<ProblemForm | null>(null);
  const [lang, setLang] = useState<Language>('python');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadList = () => api<ProblemRow[]>(`/problems${search ? `?search=${encodeURIComponent(search)}` : ''}`).then(setList);

  useEffect(() => {
    const t = setTimeout(loadList, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const open = async (id: string) => {
    setMessage(null);
    const p = await api(`/problems/${id}`);
    setForm({
      id: p.id,
      title: p.title,
      description: p.description,
      difficulty: p.difficulty,
      tags: p.tags.join(', '),
      timeLimitMs: p.timeLimitMs,
      memoryLimitMb: p.memoryLimitMb,
      templates: Object.fromEntries(p.templates.map((t: { language: Language; starterCode: string }) => [t.language, t.starterCode])),
      testCases: p.testCases.map((t: TestCase) => ({ input: t.input, expectedOutput: t.expectedOutput, isHidden: t.isHidden })),
    });
    setLang(p.templates[0]?.language ?? 'python');
  };

  const save = async () => {
    if (!form) return;
    setBusy(true);
    setMessage(null);
    try {
      const body = {
        title: form.title,
        description: form.description,
        difficulty: form.difficulty,
        tags: form.tags.split(',').map((t) => t.trim()).filter(Boolean),
        timeLimitMs: form.timeLimitMs,
        memoryLimitMb: form.memoryLimitMb,
        templates: Object.entries(form.templates)
          .filter(([, code]) => code !== undefined)
          .map(([language, starterCode]) => ({ language, starterCode })),
        testCases: form.testCases,
      };
      const saved = form.id
        ? await api(`/problems/${form.id}`, { method: 'PUT', body })
        : await api('/problems', { body });
      setForm({ ...form, id: saved.id });
      setMessage({ ok: true, text: 'Сохранено' });
      loadList();
    } catch (e) {
      setMessage({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!form?.id || !confirm(`Удалить задачу «${form.title}»?`)) return;
    try {
      await api(`/problems/${form.id}`, { method: 'DELETE' });
      setForm(null);
      loadList();
    } catch (e) {
      setMessage({ ok: false, text: errorText(e) });
    }
  };

  const update = (patch: Partial<ProblemForm>) => form && setForm({ ...form, ...patch });
  const updateTest = (i: number, patch: Partial<TestCase>) =>
    form && setForm({ ...form, testCases: form.testCases.map((t, j) => (j === i ? { ...t, ...patch } : t)) });

  return (
    <Shell>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 24, alignItems: 'flex-start' }}>
        <section style={{ flex: '1 1 280px', maxWidth: 320, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h1 style={{ fontSize: 22, flex: 1 }}>Банк задач</h1>
            <button className="btn btn-primary btn-sm" onClick={() => { setForm({ ...EMPTY }); setLang('python'); setMessage(null); }}>+ Задача</button>
          </div>
          <label>
            <span className="sr-only">Поиск задач</span>
            <input className="input" placeholder="Поиск по названию или тегу…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </label>
          {list.map((p) => (
            <button
              key={p.id}
              onClick={() => open(p.id)}
              style={{
                textAlign: 'left', display: 'flex', flexDirection: 'column', gap: 6, padding: 12, borderRadius: 8, cursor: 'pointer',
                background: form?.id === p.id ? 'var(--active)' : 'transparent',
                border: `1px solid ${form?.id === p.id ? '#2f3a4f' : 'transparent'}`,
              }}
            >
              <span style={{ fontWeight: 600 }}>{p.title}</span>
              <span style={{ display: 'flex', gap: 8, fontSize: 12 }}>
                <span style={{ color: DIFFICULTY[p.difficulty]?.color }}>{DIFFICULTY[p.difficulty]?.label}</span>
                <span className="muted">{p._count.testCases} тестов · {p.templates.length} яз.</span>
              </span>
            </button>
          ))}
          {list.length === 0 && <p className="muted">Задач пока нет.</p>}
        </section>

        <section style={{ flex: '999 1 560px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 18 }}>
          {!form ? (
            <div className="card muted">Выберите задачу слева или создайте новую.</div>
          ) : (
            <>
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
                <input className="input" style={{ flex: 1, minWidth: 240, fontSize: 18, fontWeight: 600 }} placeholder="Название задачи" value={form.title} onChange={(e) => update({ title: e.target.value })} aria-label="Название задачи" />
                {form.id && <button className="btn btn-danger" onClick={remove}>Удалить</button>}
                <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? 'Сохраняю…' : 'Сохранить'}</button>
              </div>
              {message && <div className={message.ok ? 'chip chip-success' : 'error-box'} style={message.ok ? { alignSelf: 'flex-start' } : undefined}>{message.text}</div>}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
                <label className="field">Сложность
                  <select className="select" value={form.difficulty} onChange={(e) => update({ difficulty: e.target.value as ProblemForm['difficulty'] })}>
                    {Object.entries(DIFFICULTY).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                </label>
                <label className="field">Лимит времени, мс
                  <input className="input" type="number" min={100} max={10000} value={form.timeLimitMs} onChange={(e) => update({ timeLimitMs: Number(e.target.value) })} />
                </label>
                <label className="field">Лимит памяти, МБ
                  <input className="input" type="number" min={32} max={256} value={form.memoryLimitMb} onChange={(e) => update({ memoryLimitMb: Number(e.target.value) })} />
                </label>
                <label className="field">Теги через запятую
                  <input className="input" value={form.tags} onChange={(e) => update({ tags: e.target.value })} />
                </label>
              </div>

              <label className="field">Условие (Markdown)
                <textarea className="textarea input-mono" rows={8} value={form.description} onChange={(e) => update({ description: e.target.value })} />
              </label>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 4 }}>
                  <span style={{ color: 'var(--text-2)', fontWeight: 500, marginRight: 12 }}>Шаблон решения</span>
                  {LANGS.map((l) => (
                    <button key={l} className={`tab${lang === l ? ' active' : ''}`} onClick={() => setLang(l)}>
                      {LANGUAGE_LABEL[l]}{form.templates[l] !== undefined ? '' : ' +'}
                    </button>
                  ))}
                </div>
                {form.templates[lang] !== undefined ? (
                  <>
                    <textarea className="textarea input-mono" rows={10} value={form.templates[lang]} onChange={(e) => update({ templates: { ...form.templates, [lang]: e.target.value } })} aria-label={`Шаблон ${LANGUAGE_LABEL[lang]}`} />
                    <button className="btn btn-ghost btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => { const t = { ...form.templates }; delete t[lang]; update({ templates: t }); }}>Убрать шаблон {LANGUAGE_LABEL[lang]}</button>
                  </>
                ) : (
                  <button className="btn btn-sm" style={{ alignSelf: 'flex-start' }} onClick={() => update({ templates: { ...form.templates, [lang]: '' } })}>Добавить шаблон {LANGUAGE_LABEL[lang]}</button>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center' }}>
                  <span style={{ color: 'var(--text-2)', fontWeight: 500, flex: 1 }}>Тест-кейсы · {form.testCases.length}</span>
                  <button className="btn btn-sm" onClick={() => update({ testCases: [...form.testCases, { input: '', expectedOutput: '', isHidden: false }] })}>+ Тест</button>
                </div>
                <div className="table-wrap">
                  <table className="table">
                    <thead><tr><th>#</th><th>Ввод (stdin)</th><th>Ожидаемый вывод</th><th>Скрытый</th><th /></tr></thead>
                    <tbody>
                      {form.testCases.map((t, i) => (
                        <tr key={i}>
                          <td className="muted">{i + 1}</td>
                          <td><textarea className="textarea input-mono" rows={2} value={t.input} onChange={(e) => updateTest(i, { input: e.target.value })} aria-label={`Ввод теста ${i + 1}`} /></td>
                          <td><textarea className="textarea input-mono" rows={2} value={t.expectedOutput} onChange={(e) => updateTest(i, { expectedOutput: e.target.value })} aria-label={`Вывод теста ${i + 1}`} /></td>
                          <td><input type="checkbox" checked={t.isHidden} onChange={(e) => updateTest(i, { isHidden: e.target.checked })} aria-label={`Тест ${i + 1} скрытый`} /></td>
                          <td><button className="btn btn-ghost btn-sm" aria-label={`Удалить тест ${i + 1}`} onClick={() => update({ testCases: form.testCases.filter((_, j) => j !== i) })}>✕</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="muted" style={{ margin: 0, fontSize: 13 }}>Решение читает ввод из stdin и печатает ответ в stdout. Пробелы в конце строк при сравнении не учитываются.</p>
              </div>
            </>
          )}
        </section>
      </div>
    </Shell>
  );
}
