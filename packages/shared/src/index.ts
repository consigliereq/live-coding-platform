// Общие типы для фронтенда, API и сервиса запуска кода.

export type Language = 'python' | 'javascript' | 'java' | 'cpp';

export type RunType = 'run' | 'test';

export type RunStatus =
  | 'queued'
  | 'running'
  | 'success'
  | 'runtime_error'
  | 'compile_error'
  | 'timeout'
  | 'memory_limit';

export type TestStatus = 'passed' | 'failed' | 'error' | 'timeout';

export interface RunRequest {
  sessionId: string;
  type: RunType;
  language: Language;
  code: string;
  stdin?: string;
  problemId?: string;
}

export interface TestResult {
  testCaseId: string;
  status: TestStatus;
  timeMs: number;
  actualOutput?: string; // скрыто от кандидата для скрытых тестов
}

export interface RunResult {
  runId: string;
  status: RunStatus;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timeMs: number;
  memoryKb: number;
  tests?: TestResult[];
}

export const LIMITS = {
  timeMs: 10_000,
  memoryMb: 256,
  cpus: 0.5,
  maxCodeBytes: 64 * 1024,
  maxOutputBytes: 1024 * 1024,
} as const;
