// Загружается первым импортом в main.ts: .env лежит в корне репозитория, npm запускает API из apps/api.
import { resolve } from 'node:path';
import { config } from 'dotenv';

config({ path: resolve(process.cwd(), '../../.env') });
