// Общие типы для фронтенда, API и сервиса запуска кода.

export type Language = 'python' | 'javascript' | 'java' | 'cpp';

export const LANGUAGES: Language[] = ['python', 'javascript', 'java', 'cpp'];

export type RunType = 'run' | 'test';

export type RunStatus =
  | 'queued'
  | 'running'
  | 'success'
  | 'runtime_error'
  | 'compile_error'
  | 'timeout'
  | 'memory_limit'
  | 'output_limit'
  | 'internal_error';

export type TestStatus = 'passed' | 'failed' | 'error' | 'timeout';

/** Тест-кейс, который передаётся в песочницу. */
export interface TestCaseInput {
  id: string;
  input: string;
  expectedOutput: string;
  hidden: boolean;
}

/** Что runner получает из очереди. */
export interface ExecuteRequest {
  language: Language;
  code: string;
  stdin?: string;
  tests?: TestCaseInput[];
  /** Лимит времени на один запуск, мс. По умолчанию LIMITS.timeMs. */
  timeLimitMs?: number;
}

export interface RunRequest extends ExecuteRequest {
  sessionId: string;
  type: RunType;
  problemId?: string;
}

export interface TestResult {
  testCaseId: string;
  hidden: boolean;
  status: TestStatus;
  timeMs: number;
  actualOutput?: string; // API скрывает его для скрытых тестов
  stderr?: string;
}

export interface RunResult {
  status: RunStatus;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timeMs: number;
  compileOutput?: string;
  tests?: TestResult[];
}

export const LIMITS = {
  timeMs: 10_000,
  compileTimeMs: 20_000,
  memoryMb: 256,
  cpus: 0.5,
  maxCodeBytes: 64 * 1024,
  maxOutputBytes: 1024 * 1024,
  maxTests: 50,
} as const;

/** Имя очереди BullMQ для запусков кода. */
export const RUN_QUEUE = 'code-runs';
