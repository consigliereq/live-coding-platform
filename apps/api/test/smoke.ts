// Сквозная проверка API: интервьюер → задача → комната → кандидат → запуски → отчёт.
// Нужны запущенные API, runner, Postgres и Redis.  npm run test:smoke -w @lcp/api
const BASE = process.env.API_URL ?? 'http://localhost:3000/api';

let passed = 0;
let failed = 0;

async function call(method: string, path: string, opts: { token?: string; body?: unknown } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let data: any;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

function check(name: string, ok: boolean, details?: unknown) {
  if (ok) {
    passed++;
    console.log(`PASS  ${name}`);
  } else {
    failed++;
    console.log(`FAIL  ${name}`);
    if (details !== undefined) console.log('      ', JSON.stringify(details).slice(0, 800));
  }
}

async function waitForApi() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await call('GET', '/health');
      if (r.status === 200) return true;
    } catch {
      /* ещё не поднялся */
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  return false;
}

const SUM = 'a, b = map(int, input().split())\nprint(a + b)';
const WRONG = 'a, b = map(int, input().split())\nprint(a * b)';

async function main() {
  console.log(`Проверка API: ${BASE}\n`);
  const up = await waitForApi();
  check('API отвечает на /health', up);
  if (!up) return;

  // --- интервьюер ---
  const email = `smoke-${Date.now()}@test.local`;
  const reg = await call('POST', '/auth/register', { body: { email, password: 'password123', name: 'Smoke' } });
  check('Регистрация', reg.status === 201 && !!reg.data?.accessToken, reg);
  const token = reg.data?.accessToken as string;

  const badLogin = await call('POST', '/auth/login', { body: { email, password: 'wrong-pass' } });
  check('Неверный пароль → 401', badLogin.status === 401, badLogin);

  const login = await call('POST', '/auth/login', { body: { email, password: 'password123' } });
  check('Вход', login.status === 200 && !!login.data?.refreshToken, login);

  const refreshed = await call('POST', '/auth/refresh', { body: { refreshToken: login.data?.refreshToken } });
  check('Обновление токена', refreshed.status === 200 && !!refreshed.data?.accessToken, refreshed);

  const me = await call('GET', '/auth/me', { token });
  check('Профиль /auth/me', me.status === 200 && me.data?.email === email, me);

  const noToken = await call('GET', '/problems');
  check('Без токена → 401', noToken.status === 401, noToken);

  const invalid = await call('POST', '/problems', { token, body: { title: 'x' } });
  check('Невалидная задача → 400', invalid.status === 400, invalid);

  const problem = await call('POST', '/problems', {
    token,
    body: {
      title: 'Сумма двух чисел',
      description: 'Выведите a + b',
      tags: ['Математика'],
      timeLimitMs: 2000,
      templates: [{ language: 'python', starterCode: '# ваше решение' }],
      testCases: [
        { input: '1 2\n', expectedOutput: '3' },
        { input: '-7 7\n', expectedOutput: '0', isHidden: true },
      ],
    },
  });
  check('Создание задачи', problem.status === 201 && problem.data?.testCases?.length === 2, problem);
  const problemId = problem.data?.id as string;

  const list = await call('GET', '/problems?search=сумма', { token });
  check('Поиск задач', list.status === 200 && list.data?.some((p: any) => p.id === problemId), list);

  const session = await call('POST', '/sessions', {
    token,
    body: { problemId, language: 'python', candidateName: 'Тест Кандидат', durationMin: 60 },
  });
  check('Создание комнаты', session.status === 201 && !!session.data?.inviteToken, session);
  const sessionId = session.data?.id as string;
  const invite = session.data?.inviteToken as string;

  // --- кандидат ---
  const preview = await call('GET', `/sessions/invite/${invite}`);
  check('Предпросмотр приглашения', preview.status === 200 && preview.data?.problemTitle === 'Сумма двух чисел', preview);

  const join = await call('POST', `/sessions/invite/${invite}/join`, { body: { name: 'Айгерим' } });
  check('Кандидат входит по ссылке', join.status === 200 && !!join.data?.accessToken, join);
  const ctoken = join.data?.accessToken as string;

  const room = await call('GET', `/sessions/${sessionId}`, { token: ctoken });
  check(
    'Кандидат видит только открытые тесты',
    room.status === 200 &&
      room.data?.status === 'ACTIVE' &&
      room.data?.problem?.testCases?.length === 1 &&
      room.data?.problem?.hiddenTestCount === 1 &&
      room.data?.inviteUrl === undefined,
    room,
  );

  const forbidden = await call('GET', '/problems', { token: ctoken });
  check('Кандидату банк задач недоступен → 403', forbidden.status === 403, forbidden);

  const run = await call('POST', `/sessions/${sessionId}/runs`, {
    token: ctoken,
    body: { type: 'run', code: SUM, stdin: '20 22\n' },
  });
  check('Запуск кода кандидатом', run.status === 201 && run.data?.status === 'success' && run.data?.stdout?.trim() === '42', run);

  const ctest = await call('POST', `/sessions/${sessionId}/runs`, { token: ctoken, body: { type: 'test', code: SUM } });
  check(
    'Тесты кандидата: только открытые',
    ctest.status === 201 && ctest.data?.summary?.total === 1 && ctest.data?.summary?.passed === 1,
    ctest,
  );

  // --- интервьюер проверяет ---
  const wrong = await call('POST', `/sessions/${sessionId}/runs`, { token, body: { type: 'test', code: WRONG } });
  const hiddenWrong = wrong.data?.tests?.find((t: any) => t.hidden);
  check(
    'Интервьюер: неверное решение, видит вывод скрытого теста',
    wrong.status === 201 && wrong.data?.summary?.total === 2 && hiddenWrong?.status === 'failed' && hiddenWrong?.actualOutput?.trim() === '-49',
    wrong,
  );

  const right = await call('POST', `/sessions/${sessionId}/runs`, { token, body: { type: 'test', code: SUM } });
  check('Интервьюер: верное решение 2 из 2', right.data?.summary?.passed === 2 && right.data?.summary?.total === 2, right);

  const candidateSeesInterviewerRun = await call('GET', `/runs/${right.data?.id}`, { token: ctoken });
  check('Кандидат не видит полный прогон интервьюера → 403', candidateSeesInterviewerRun.status === 403, candidateSeesInterviewerRun);

  const runs = await call('GET', `/sessions/${sessionId}/runs`, { token });
  check('История запусков', runs.status === 200 && runs.data?.length === 4, runs);

  const fb = await call('PUT', `/sessions/${sessionId}/feedback`, {
    token,
    body: { notes: 'Хорошо рассуждает', score: 4, decision: 'HIRE' },
  });
  check('Заметки и оценка', fb.status === 200 && fb.data?.score === 4, fb);

  const finish = await call('POST', `/sessions/${sessionId}/finish`, { token, body: { finalCode: SUM } });
  check('Завершение сессии', finish.status === 200 && finish.data?.status === 'FINISHED', finish);

  const report = await call('GET', `/sessions/${sessionId}/report`, { token });
  check(
    'Отчёт',
    report.status === 200 &&
      report.data?.summary?.runs === 4 &&
      report.data?.summary?.lastTest?.passed === 2 &&
      report.data?.feedback?.decision === 'HIRE' &&
      report.data?.finalCode === SUM,
    report.data?.summary,
  );

  const afterFinish = await call('POST', `/sessions/${sessionId}/runs`, { token: ctoken, body: { type: 'run', code: SUM } });
  check('Запуск после завершения → 400', afterFinish.status === 400, afterFinish);

  const deadInvite = await call('GET', `/sessions/invite/${invite}`);
  check('Ссылка после завершения → 410', deadInvite.status === 410, deadInvite);

  // --- чужая организация ---
  const other = await call('POST', '/auth/register', {
    body: { email: `other-${Date.now()}@test.local`, password: 'password123', name: 'Other' },
  });
  const foreign = await call('GET', `/sessions/${sessionId}/report`, { token: other.data?.accessToken });
  check('Чужая организация не видит отчёт → 403', foreign.status === 403, foreign);

  // --- демо-данные ---
  const demo = await call('POST', '/auth/login', { body: { email: 'demo@livecode.local', password: 'demo12345' } });
  const demoProblems = await call('GET', '/problems', { token: demo.data?.accessToken });
  check('Демо-пользователь и 3 задачи из сида', demo.status === 200 && demoProblems.data?.length >= 3, demoProblems);
}

main()
  .catch((e) => {
    failed++;
    console.error('Ошибка:', e);
  })
  .finally(() => {
    console.log(`\nИтог: ${passed} из ${passed + failed}`);
    process.exit(failed ? 1 : 0);
  });
