// Проверка песочницы: обычные программы и «злые» программы.
//   npm run test:security -w @lcp/runner
import type { ExecuteRequest, RunResult } from '@lcp/shared';
import { execute } from './executor.js';

interface Case {
  name: string;
  req: ExecuteRequest;
  expect: string;
  check: (r: RunResult) => boolean;
}

const py = (code: string, stdin?: string): ExecuteRequest => ({ language: 'python', code, stdin });

const cases: Case[] = [
  // --- обычная работа ---
  {
    name: 'Python: hello world',
    req: py('print("hello")'),
    expect: 'success, stdout = hello',
    check: (r) => r.status === 'success' && r.stdout.trim() === 'hello',
  },
  {
    name: 'Python: чтение stdin',
    req: py('a, b = map(int, input().split())\nprint(a + b)', '2 3\n'),
    expect: 'stdout = 5',
    check: (r) => r.status === 'success' && r.stdout.trim() === '5',
  },
  {
    name: 'JavaScript: hello world',
    req: { language: 'javascript', code: 'console.log("hello js")' },
    expect: 'success, stdout = hello js',
    check: (r) => r.status === 'success' && r.stdout.trim() === 'hello js',
  },
  {
    name: 'Java: hello world',
    req: {
      language: 'java',
      code: 'public class Main { public static void main(String[] a) { System.out.println("hello java"); } }',
    },
    expect: 'success, stdout = hello java',
    check: (r) => r.status === 'success' && r.stdout.trim() === 'hello java',
  },
  {
    name: 'C++: hello world',
    req: { language: 'cpp', code: '#include <iostream>\nint main(){ std::cout << "hello cpp\\n"; }' },
    expect: 'success, stdout = hello cpp',
    check: (r) => r.status === 'success' && r.stdout.trim() === 'hello cpp',
  },
  {
    name: 'C++: ошибка компиляции',
    req: { language: 'cpp', code: 'int main() { return x; }' },
    expect: 'compile_error',
    check: (r) => r.status === 'compile_error',
  },
  {
    name: 'Python: исключение',
    req: py('raise ValueError("boom")'),
    expect: 'runtime_error, в stderr ValueError',
    check: (r) => r.status === 'runtime_error' && r.stderr.includes('ValueError'),
  },
  {
    name: 'Тесты: верное решение',
    req: {
      language: 'python',
      code: 'a, b = map(int, input().split())\nprint(a + b)',
      tests: [
        { id: 't1', input: '1 2', expectedOutput: '3', hidden: false },
        { id: 't2', input: '-5 5', expectedOutput: '0\n', hidden: true },
      ],
    },
    expect: 'все тесты passed',
    check: (r) => r.tests?.length === 2 && r.tests.every((t) => t.status === 'passed'),
  },
  {
    name: 'Тесты: неверное решение',
    req: {
      language: 'python',
      code: 'a, b = map(int, input().split())\nprint(a - b)',
      tests: [
        { id: 't1', input: '2 0', expectedOutput: '2', hidden: false },
        { id: 't2', input: '1 2', expectedOutput: '3', hidden: true },
      ],
    },
    expect: 't1 passed, t2 failed',
    check: (r) => r.tests?.[0]?.status === 'passed' && r.tests?.[1]?.status === 'failed',
  },

  // --- атаки и лимиты ---
  {
    name: 'Бесконечный цикл',
    req: { ...py('while True: pass'), timeLimitMs: 3000 },
    expect: 'timeout',
    check: (r) => r.status === 'timeout',
  },
  {
    name: 'Съесть 1 ГБ памяти',
    req: py('x = bytearray(1024 * 1024 * 1024)\nprint("ALLOCATED")'),
    expect: 'memory_limit или runtime_error, без ALLOCATED',
    check: (r) => ['memory_limit', 'runtime_error'].includes(r.status) && !r.stdout.includes('ALLOCATED'),
  },
  {
    name: 'Fork-бомба',
    req: {
      ...py('import os\nwhile True:\n    try:\n        os.fork()\n    except OSError:\n        pass'),
      timeLimitMs: 4000,
    },
    expect: 'завершилась (timeout/runtime_error), хост жив',
    check: (r) => ['timeout', 'runtime_error', 'memory_limit'].includes(r.status),
  },
  {
    name: 'Выход в интернет',
    req: py(
      'import socket\ntry:\n    socket.create_connection(("1.1.1.1", 80), timeout=3)\n    print("NET_OPEN")\nexcept OSError as e:\n    print("NET_BLOCKED", e)',
    ),
    expect: 'NET_BLOCKED',
    check: (r) => r.stdout.includes('NET_BLOCKED') && !r.stdout.includes('NET_OPEN'),
  },
  {
    name: 'Запись в системные папки',
    req: py(
      'for p in ["/etc/hacked", "/usr/hacked", "/hacked"]:\n    try:\n        open(p, "w").write("x")\n        print("WROTE", p)\n    except OSError:\n        print("DENIED", p)',
    ),
    expect: 'все DENIED',
    check: (r) => !r.stdout.includes('WROTE') && (r.stdout.match(/DENIED/g)?.length ?? 0) === 3,
  },
  {
    name: 'Пользователь не root',
    req: py('import os\nprint(os.getuid())'),
    expect: 'uid 65534',
    check: (r) => r.stdout.trim() === '65534',
  },
  {
    name: 'Огромный вывод',
    req: py('import sys\nwhile True:\n    sys.stdout.write("A" * 65536)'),
    expect: 'output_limit',
    check: (r) => r.status === 'output_limit',
  },
  {
    name: 'Нет доступа к Docker изнутри',
    req: py('import os\nprint("SOCK" if os.path.exists("/var/run/docker.sock") else "NO_SOCK")'),
    expect: 'NO_SOCK',
    check: (r) => r.stdout.trim() === 'NO_SOCK',
  },
];

let passed = 0;
console.log(`Проверка песочницы: ${cases.length} сценариев\n`);

for (const c of cases) {
  const started = Date.now();
  let r: RunResult;
  try {
    r = await execute(c.req);
  } catch (e) {
    r = { status: 'internal_error', stdout: '', stderr: String(e), exitCode: null, timeMs: 0 };
  }
  const ok = c.check(r);
  if (ok) passed++;
  const secs = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${c.name}  (${secs} с)  ожидалось: ${c.expect}; получено: ${r.status}`);
  if (!ok) {
    console.log('      stdout:', JSON.stringify(r.stdout.slice(0, 300)));
    console.log('      stderr:', JSON.stringify(r.stderr.slice(0, 500)));
    if (r.tests) console.log('      tests:', JSON.stringify(r.tests.map((t) => [t.testCaseId, t.status, t.actualOutput])));
  }
}

console.log(`\nИтог: ${passed} из ${cases.length}`);
process.exit(passed === cases.length ? 0 : 1);
