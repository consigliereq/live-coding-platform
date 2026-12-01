export type Language = 'python' | 'javascript' | 'java' | 'cpp';

export const LANGUAGE_LABEL: Record<Language, string> = {
  python: 'Python 3.12',
  javascript: 'JavaScript (Node 22)',
  java: 'Java 21',
  cpp: 'C++ 20',
};

/** Язык Monaco для подсветки */
export const MONACO_LANGUAGE: Record<Language, string> = {
  python: 'python',
  javascript: 'javascript',
  java: 'java',
  cpp: 'cpp',
};

export const FILE_NAME: Record<Language, string> = {
  python: 'main.py',
  javascript: 'main.js',
  java: 'Main.java',
  cpp: 'main.cpp',
};

export const DIFFICULTY: Record<string, { label: string; color: string }> = {
  EASY: { label: 'Лёгкая', color: 'var(--success)' },
  MEDIUM: { label: 'Средняя', color: 'var(--warning)' },
  HARD: { label: 'Сложная', color: 'var(--danger)' },
};

export const SESSION_STATUS: Record<string, { label: string; chip: string }> = {
  SCHEDULED: { label: 'Запланировано', chip: 'chip-info' },
  ACTIVE: { label: 'Идёт сейчас', chip: 'chip-warning' },
  FINISHED: { label: 'Завершено', chip: 'chip-success' },
};

export const RUN_STATUS: Record<string, string> = {
  queued: 'В очереди',
  running: 'Выполняется',
  success: 'Успешно',
  runtime_error: 'Ошибка выполнения',
  compile_error: 'Ошибка компиляции',
  timeout: 'Превышен лимит времени',
  memory_limit: 'Превышен лимит памяти',
  output_limit: 'Слишком большой вывод',
  internal_error: 'Внутренняя ошибка',
};

export const TEST_STATUS: Record<string, { label: string; cls: string; mark: string }> = {
  passed: { label: 'пройден', cls: 'chip-success', mark: '✓' },
  failed: { label: 'неверный ответ', cls: 'chip-danger', mark: '✗' },
  error: { label: 'ошибка', cls: 'chip-danger', mark: '✗' },
  timeout: { label: 'лимит времени', cls: 'chip-danger', mark: '✗' },
};

export const DECISION: Record<string, { label: string; color: string }> = {
  HIRE: { label: 'Нанять', color: 'var(--success)' },
  MAYBE: { label: 'Под вопросом', color: 'var(--warning)' },
  NO_HIRE: { label: 'Не нанимать', color: 'var(--danger)' },
};

export function initials(name?: string | null) {
  return (name ?? '?')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

export function formatDateTime(iso?: string | null) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
