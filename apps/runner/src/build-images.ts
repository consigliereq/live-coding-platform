// Сборка Docker-образов песочниц: npm run images:build -w @lcp/runner
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LANGUAGE_SPECS } from './languages.js';

const imagesRoot = join(dirname(fileURLToPath(import.meta.url)), '..', 'images');
let failed = 0;

for (const [lang, spec] of Object.entries(LANGUAGE_SPECS)) {
  console.log(`\n=== ${lang}: собираю ${spec.image}`);
  const r = spawnSync('docker', ['build', '-t', spec.image, join(imagesRoot, spec.imageDir)], {
    stdio: 'inherit',
    windowsHide: true,
  });
  if (r.status !== 0) {
    console.error(`!!! ${lang}: сборка не удалась`);
    failed++;
  }
}

console.log(failed ? `\nНе собралось образов: ${failed}` : '\nВсе образы собраны');
process.exit(failed ? 1 : 0);
