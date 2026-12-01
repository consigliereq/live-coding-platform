import {
  LIMITS,
  type ExecuteRequest,
  type RunResult,
  type RunStatus,
  type TestCaseInput,
  type TestResult,
} from '@lcp/shared';
import type { DockerResult } from './docker.js';
import { LANGUAGE_SPECS, type LanguageSpec } from './languages.js';
import { Sandbox } from './sandbox.js';

const MAX_SHOWN_OUTPUT = 4000;

/** Сравнение вывода: игнорируем \r, пробелы в конце строк и пустые строки в конце. */
export function normalizeOutput(s: string): string {
  return s
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .trimEnd();
}

export function statusOf(r: DockerResult): RunStatus {
  if (r.timedOut) return 'timeout';
  if (r.outputExceeded) return 'output_limit';
  if (r.exitCode === 137) return 'memory_limit'; // SIGKILL от OOM killer
  if (r.exitCode !== 0) return 'runtime_error';
  return 'success';
}

function clip(s: string): string {
  return s.length > MAX_SHOWN_OUTPUT ? `${s.slice(0, MAX_SHOWN_OUTPUT)}\n… (вывод обрезан)` : s;
}

/** Поднимает песочницу, записывает код и компилирует его (если нужно). */
async function prepare(
  spec: LanguageSpec,
  code: string,
): Promise<{ sandbox: Sandbox; compileError?: RunResult; compileOutput?: string }> {
  const sandbox = new Sandbox(spec);
  await sandbox.start();
  await sandbox.writeFile(spec.fileName, code);

  if (!spec.compile) return { sandbox };

  const c = await sandbox.exec(spec.compile, '', LIMITS.compileTimeMs);
  const compileOutput = clip(c.stdout + c.stderr);
  if (c.exitCode !== 0 || c.timedOut) {
    return {
      sandbox,
      compileError: {
        status: c.timedOut ? 'timeout' : 'compile_error',
        stdout: '',
        stderr: compileOutput,
        exitCode: c.exitCode,
        timeMs: c.timeMs,
        compileOutput,
      },
    };
  }
  return { sandbox, compileOutput };
}

async function runTests(
  spec: LanguageSpec,
  code: string,
  first: Sandbox,
  tests: TestCaseInput[],
  timeLimitMs: number,
): Promise<TestResult[]> {
  let sandbox = first;
  const results: TestResult[] = [];

  for (const t of tests) {
    // после таймаута или OOM контейнер уничтожен — поднимаем новый
    if (!sandbox.isAlive) {
      const p = await prepare(spec, code);
      sandbox = p.sandbox;
    }
    const r = await sandbox.exec(spec.run, t.input, timeLimitMs);
    const status = statusOf(r);
    let testStatus: TestResult['status'];
    if (status === 'timeout') testStatus = 'timeout';
    else if (status !== 'success') testStatus = 'error';
    else testStatus = normalizeOutput(r.stdout) === normalizeOutput(t.expectedOutput) ? 'passed' : 'failed';

    results.push({
      testCaseId: t.id,
      hidden: t.hidden,
      status: testStatus,
      timeMs: r.timeMs,
      actualOutput: clip(r.stdout),
      stderr: r.stderr ? clip(r.stderr) : undefined,
    });
  }

  await sandbox.destroy();
  return results;
}

/** Главная функция runner'а: выполнить код или прогнать его по тестам. */
export async function execute(req: ExecuteRequest): Promise<RunResult> {
  const spec = LANGUAGE_SPECS[req.language];
  if (!spec) {
    return { status: 'internal_error', stdout: '', stderr: `Неизвестный язык: ${req.language}`, exitCode: null, timeMs: 0 };
  }
  if (Buffer.byteLength(req.code, 'utf8') > LIMITS.maxCodeBytes) {
    return { status: 'internal_error', stdout: '', stderr: 'Код больше 64 КБ', exitCode: null, timeMs: 0 };
  }
  if (req.tests && req.tests.length > LIMITS.maxTests) {
    return { status: 'internal_error', stdout: '', stderr: `Больше ${LIMITS.maxTests} тестов`, exitCode: null, timeMs: 0 };
  }

  const timeLimitMs = Math.min(req.timeLimitMs ?? LIMITS.timeMs, LIMITS.timeMs);
  let sandbox: Sandbox | undefined;

  try {
    const p = await prepare(spec, req.code);
    sandbox = p.sandbox;
    if (p.compileError) return p.compileError;

    if (req.tests && req.tests.length > 0) {
      const tests = await runTests(spec, req.code, sandbox, req.tests, timeLimitMs);
      const totalMs = tests.reduce((s, t) => s + t.timeMs, 0);
      return {
        status: 'success',
        stdout: '',
        stderr: '',
        exitCode: 0,
        timeMs: totalMs,
        compileOutput: p.compileOutput,
        tests,
      };
    }

    const r = await sandbox.exec(spec.run, req.stdin ?? '', timeLimitMs);
    return {
      status: statusOf(r),
      stdout: clip(r.stdout),
      stderr: clip(r.stderr),
      exitCode: r.exitCode,
      timeMs: r.timeMs,
      compileOutput: p.compileOutput,
    };
  } catch (e) {
    return {
      status: 'internal_error',
      stdout: '',
      stderr: e instanceof Error ? e.message : String(e),
      exitCode: null,
      timeMs: 0,
    };
  } finally {
    await sandbox?.destroy();
  }
}
