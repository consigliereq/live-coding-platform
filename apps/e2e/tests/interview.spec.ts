import { expect, test, type Page } from '@playwright/test';

const SOLUTION = `def two_sum(nums, target):
    seen = {}
    for i, x in enumerate(nums):
        if target - x in seen:
            return [seen[target - x], i]
        seen[x] = i
    return [-1, -1]


n, target = map(int, input().split())
nums = list(map(int, input().split()))
print(*two_sum(nums, target))
`;

/** Вставить текст в Monaco целиком (как Ctrl+V), без автоотступов от набора с клавиатуры. */
async function pasteIntoEditor(page: Page, text: string) {
  const editor = page.locator('.room-center .monaco-editor').first();
  await editor.click();
  await page.keyboard.press('Control+A');
  await page.evaluate((code) => {
    const ta = document.querySelector<HTMLTextAreaElement>('.room-center .monaco-editor textarea')!;
    const dt = new DataTransfer();
    dt.setData('text/plain', code);
    ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, text);
}

// Monaco рисует пробелы как неразрывные (\u00a0) — приводим к обычным
const editorText = async (page: Page) =>
  (await page.locator('.room-center .view-lines').innerText()).replace(/\u00a0/g, ' ');

/** Состояние WebRTC из отладочной функции страницы. */
const rtc = (page: Page) =>
  page.evaluate(async () => (await (window as unknown as { __lcpRtc?: () => Promise<{ state: string; receiving: string[] }[]> }).__lcpRtc?.()) ?? []);

test('полное собеседование: интервьюер и кандидат', async ({ browser }) => {
  const interviewerCtx = await browser.newContext({ permissions: ['camera', 'microphone'] });
  const candidateCtx = await browser.newContext({ permissions: ['camera', 'microphone'] });
  const interviewer = await interviewerCtx.newPage();
  const candidate = await candidateCtx.newPage();
  interviewer.on('dialog', (d) => d.accept());

  await test.step('интервьюер входит', async () => {
    await interviewer.goto('/login');
    await interviewer.getByLabel('Email').fill('demo@livecode.local');
    await interviewer.getByLabel('Пароль').fill('demo12345');
    await interviewer.getByRole('button', { name: 'Войти', exact: true }).click();
    await expect(interviewer).toHaveURL(/\/app$/);
    await expect(interviewer.getByRole('heading', { name: 'Собеседования' })).toBeVisible();
  });

  let inviteUrl = '';
  await test.step('создаёт комнату и получает ссылку', async () => {
    await interviewer.getByLabel('Задача').selectOption({ label: 'Два числа с заданной суммой' });
    await interviewer.getByLabel('Имя кандидата').fill('E2E Кандидат');
    await interviewer.getByRole('button', { name: 'Создать комнату' }).click();
    const code = interviewer.locator('aside code');
    await expect(code).toContainText('/j/');
    inviteUrl = new URL(await code.innerText()).pathname;
    await interviewer.getByRole('link', { name: 'Войти в комнату' }).last().click();
    await expect(interviewer).toHaveURL(/\/room\//);
  });

  await test.step('кандидат входит по ссылке через лобби', async () => {
    await candidate.goto(inviteUrl);
    await expect(candidate.getByRole('heading', { name: 'Два числа с заданной суммой' })).toBeVisible();
    await candidate.getByLabel('Ваше имя').fill('Айгерим');
    await candidate.getByRole('button', { name: 'Войти в комнату' }).click();
    await expect(candidate).toHaveURL(/\/room\//);
    await expect(candidate.getByText('Синхронизировано')).toBeVisible();
  });

  await test.step('код кандидата появляется у интервьюера', async () => {
    await pasteIntoEditor(candidate, SOLUTION);
    await expect.poll(() => editorText(interviewer)).toContain('seen = {}');
  });

  await test.step('кандидат видит только открытые тесты', async () => {
    await candidate.getByRole('button', { name: 'Проверить тестами' }).click();
    await expect(candidate.getByRole('button', { name: 'Тесты · 3 из 3' })).toBeVisible({ timeout: 60_000 });
    await expect(candidate.locator('.test-cell')).toHaveCount(3);
  });

  await test.step('интервьюер прогоняет все тесты, включая скрытые', async () => {
    await interviewer.getByRole('button', { name: 'Проверить тестами' }).click();
    await expect(interviewer.getByRole('button', { name: 'Тесты · 5 из 5' })).toBeVisible({ timeout: 60_000 });
    await expect(interviewer.locator('.test-cell', { hasText: 'Скрытый' })).toHaveCount(2);
    // полный прогон интервьюера кандидату не уходит
    await expect(candidate.locator('.test-cell')).toHaveCount(3);
  });

  await test.step('чат', async () => {
    await candidate.getByPlaceholder('Сообщение…').fill('Сложность O(n)');
    await candidate.getByPlaceholder('Сообщение…').press('Enter');
    await expect(interviewer.locator('.chat-log')).toContainText('Сложность O(n)');
  });

  await test.step('видеосвязь: обе стороны принимают видео', async () => {
    for (const page of [interviewer, candidate]) {
      await expect
        .poll(async () => {
          const peers = await rtc(page);
          return peers.length === 1 && peers[0].state === 'connected' && peers[0].receiving.includes('video');
        }, { timeout: 30_000 })
        .toBe(true);
      // первое видео в правой колонке — собеседник; кадры реально приходят
      await expect
        .poll(() => page.locator('.room-right video').first().evaluate((v: HTMLVideoElement) => v.videoWidth), { timeout: 20_000 })
        .toBeGreaterThan(0);
    }
  });

  await test.step('выключенный микрофон виден собеседнику', async () => {
    await interviewer.getByRole('button', { name: 'Выключить микрофон' }).click();
    await expect(candidate.locator('.room-right .video-tile').first().locator('.video-label svg')).toBeVisible();
  });

  await test.step('завершение и отчёт', async () => {
    await interviewer.getByRole('button', { name: 'Завершить' }).click();
    await expect(interviewer).toHaveURL(/\/report$/);
    await expect(candidate.getByText('Собеседование завершено')).toBeVisible();
    await expect(interviewer.getByText('5 из 5').first()).toBeVisible();
    await expect(interviewer.locator('pre')).toContainText('seen = {}');
    await interviewer.getByRole('button', { name: 'Нанять' }).click();
    await expect(interviewer.locator('.card').first()).toContainText('Нанять');
  });

  await interviewerCtx.close();
  await candidateCtx.close();
});

test('кандидат без ссылки и с чужим токеном не попадает в комнату', async ({ page }) => {
  await page.goto('/room/00000000-0000-0000-0000-000000000000');
  await expect(page.getByText('откройте ссылку-приглашение')).toBeVisible();
  await page.goto('/j/not-a-real-token');
  await expect(page.getByText('Приглашение не найдено')).toBeVisible();
});
