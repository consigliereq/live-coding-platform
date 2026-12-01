import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { Shell } from '../components/Shell';
import { api, errorText } from '../lib/api';
import { DECISION, formatDateTime, LANGUAGE_LABEL, RUN_STATUS, type Language } from '../lib/labels';

interface ReportData {
  id: string;
  candidateName: string | null;
  language: Language;
  startedAt: string | null;
  endedAt: string | null;
  finalCode: string | null;
  problem: { title: string };
  interviewer: { name: string };
  feedback: { notes: string; score: number | null; decision: string | null } | null;
  runs: {
    id: string;
    type: 'run' | 'test';
    status: string;
    timeMs: number | null;
    createdBy: 'INTERVIEWER' | 'CANDIDATE';
    createdAt: string;
    stderr: string;
    testResults: { status: string }[];
  }[];
  summary: { runs: number; lastTest: { passed: number; total: number } | null; durationMin: number | null };
}

export function Report() {
  const { id = '' } = useParams();
  const [data, setData] = useState<ReportData | null>(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  useEffect(() => {
    api<ReportData>(`/sessions/${id}/report`).then(setData).catch((e) => setError(errorText(e)));
  }, [id]);

  const saveFeedback = async (patch: { score?: number; decision?: string; notes?: string }) => {
    if (!data) return;
    setSaving(true);
    setSaveError('');
    try {
      const current = data.feedback;
      const body = {
        notes: patch.notes ?? current?.notes ?? undefined,
        score: patch.score ?? current?.score ?? undefined,
        decision: patch.decision ?? current?.decision ?? undefined,
      };
      const fb = await api(`/sessions/${id}/feedback`, { method: 'PUT', body });
      setData({ ...data, feedback: { notes: fb.notes, score: fb.score, decision: fb.decision } });
    } catch (e) {
      setSaveError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  if (error) return <Shell><div className="error-box">{error}</div></Shell>;
  if (!data) return <Shell><span className="muted">Загрузка…</span></Shell>;

  const decision = data.feedback?.decision ? DECISION[data.feedback.decision] : null;
  const firstLine = (s: string) => s.split('\n').find((l) => l.trim())?.slice(0, 80) ?? '';

  return (
    <Shell>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'flex-start', gap: 16 }}>
        <div style={{ flex: 1, minWidth: 260 }}>
          <Link to="/app" style={{ fontSize: 13, textDecoration: 'none' }}>← Все собеседования</Link>
          <h1 style={{ margin: '8px 0 4px', fontSize: 26 }}>{data.candidateName ?? 'Кандидат'}</h1>
          <div className="muted">
            {data.problem.title} · {formatDateTime(data.startedAt)} · {data.summary.durationMin ?? '—'} мин · {LANGUAGE_LABEL[data.language]}
          </div>
        </div>
        <button className="btn" onClick={() => window.print()}>Скачать PDF</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12 }}>
        <div className="card">
          <div className="muted" style={{ fontSize: 12 }}>Решение</div>
          <div style={{ marginTop: 6, fontSize: 20, fontWeight: 700, color: decision?.color }}>{decision?.label ?? '—'}</div>
        </div>
        <div className="card">
          <div className="muted" style={{ fontSize: 12 }}>Оценка</div>
          <div style={{ marginTop: 6, fontSize: 20, fontWeight: 700 }}>{data.feedback?.score ? `${data.feedback.score} из 5` : '—'}</div>
        </div>
        <div className="card">
          <div className="muted" style={{ fontSize: 12 }}>Тесты (последний прогон)</div>
          <div style={{ marginTop: 6, fontSize: 20, fontWeight: 700 }}>{data.summary.lastTest ? `${data.summary.lastTest.passed} из ${data.summary.lastTest.total}` : '—'}</div>
        </div>
        <div className="card">
          <div className="muted" style={{ fontSize: 12 }}>Запусков</div>
          <div style={{ marginTop: 6, fontSize: 20, fontWeight: 700 }}>{data.summary.runs}</div>
        </div>
      </div>

      <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 16 }}>
        <span style={{ fontWeight: 600 }}>Оценка:</span>
        <div className="tabs">
          {[1, 2, 3, 4, 5].map((s) => (
            <button key={s} className={`tab${data.feedback?.score === s ? ' active' : ''}`} disabled={saving} onClick={() => saveFeedback({ score: s })}>{s}</button>
          ))}
        </div>
        <span style={{ fontWeight: 600, marginLeft: 8 }}>Решение:</span>
        <div className="tabs">
          {Object.entries(DECISION).map(([k, v]) => (
            <button key={k} className={`tab${data.feedback?.decision === k ? ' active' : ''}`} disabled={saving} onClick={() => saveFeedback({ decision: k })}>{v.label}</button>
          ))}
        </div>
        {saveError && <span className="error-box" style={{ padding: '4px 10px' }}>{saveError}</span>}
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 20 }}>
        <section style={{ flex: '3 1 420px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h2 style={{ fontSize: 16 }}>Итоговый код</h2>
          <pre className="card" style={{ margin: 0, fontSize: 13, lineHeight: '22px', overflowX: 'auto', whiteSpace: 'pre' }}>{data.finalCode || '— код не сохранён —'}</pre>
        </section>
        <section style={{ flex: '2 1 300px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h2 style={{ fontSize: 16 }}>Заметки интервьюера</h2>
          <div className="card" style={{ lineHeight: 1.6, color: 'var(--text-2)', whiteSpace: 'pre-wrap' }}>{data.feedback?.notes || <span className="muted">Заметок нет</span>}</div>
        </section>
      </div>

      <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <h2 style={{ fontSize: 16 }}>История запусков</h2>
        <div className="table-wrap">
          <table className="table" style={{ fontSize: 13 }}>
            <thead><tr><th>Время</th><th>Кто</th><th>Тип</th><th>Результат</th><th>Время выполнения</th></tr></thead>
            <tbody>
              {data.runs.length === 0 && <tr><td colSpan={5} className="muted">Запусков не было</td></tr>}
              {data.runs.map((r) => {
                const passed = r.testResults.filter((t) => t.status === 'passed').length;
                const ok = r.type === 'test' ? passed === r.testResults.length && r.testResults.length > 0 : r.status === 'success';
                return (
                  <tr key={r.id}>
                    <td className="mono muted">{new Date(r.createdAt).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}</td>
                    <td>{r.createdBy === 'CANDIDATE' ? 'Кандидат' : 'Интервьюер'}</td>
                    <td>{r.type === 'test' ? 'Проверка тестами' : 'Запуск'}</td>
                    <td style={{ color: ok ? 'var(--success)' : 'var(--danger)' }}>
                      {r.type === 'test' && r.testResults.length ? `${passed} из ${r.testResults.length} пройдено` : RUN_STATUS[r.status] ?? r.status}
                      {!ok && r.stderr && <div className="muted mono" style={{ fontSize: 12 }}>{firstLine(r.stderr)}</div>}
                    </td>
                    <td className="mono muted">{r.timeMs != null ? `${r.timeMs} мс` : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </Shell>
  );
}
