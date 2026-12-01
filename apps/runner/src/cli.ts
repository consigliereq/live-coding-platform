// Ручной запуск файла в песочнице:
//   npm run try -w @lcp/runner -- path/to/file.py [--stdin "1 2"]
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';
import type { Language } from '@lcp/shared';
import { execute } from './executor.js';

const byExt: Record<string, Language> = { '.py': 'python', '.js': 'javascript', '.java': 'java', '.cpp': 'cpp' };

const [file, ...rest] = process.argv.slice(2);
if (!file) {
  console.error('Использование: npm run try -w @lcp/runner -- <файл> [--stdin "ввод"]');
  process.exit(1);
}
const language = byExt[extname(file)];
if (!language) {
  console.error(`Неизвестное расширение: ${extname(file)}`);
  process.exit(1);
}
const stdinIdx = rest.indexOf('--stdin');
const stdin = stdinIdx >= 0 ? rest[stdinIdx + 1] ?? '' : '';

const result = await execute({ language, code: readFileSync(file, 'utf8'), stdin });
console.log(JSON.stringify(result, null, 2));
