# LiveCode — платформа для технических собеседований

Веб-приложение для live coding интервью: общий редактор кода, запуск кода в изолированных
Docker-песочницах, видеосвязь (WebRTC) и автоматический прогон тестов.

> Учебный проект. Все 7 этапов готовы: редактор, песочница, видеосвязь, тесты, Docker, CI.

![CI](https://github.com/consigliereq/live-coding-platform/actions/workflows/ci.yml/badge.svg)

## Структура

```
apps/
  web/      фронтенд: React + TypeScript + Vite
  api/      бэкенд: NestJS (REST, WebSocket, сигналинг)
  runner/   сервис запуска кода в Docker-песочницах
  e2e/      сквозные тесты Playwright
packages/
  shared/   общие типы (языки, статусы запусков, лимиты)
deploy/     Dockerfile для api, runner, web и конфиг nginx
scripts/    служебные скрипты для Windows
docs/       проектная документация
docker-compose.yml        Postgres, Redis и coturn для разработки
docker-compose.prod.yml   продакшен-стенд целиком
```

## Требования

- Node.js 20+
- Docker Desktop (для Postgres, Redis и песочниц)
- Git

## Запуск для разработки

```bash
cp .env.example .env        # в Windows PowerShell: Copy-Item .env.example .env
npm install
npm run infra:up            # Postgres, Redis и coturn в Docker
npm run db:deploy -w @lcp/api && npm run db:seed -w @lcp/api

npm run dev:api             # http://localhost:3000/api/health
npm run dev:web             # http://localhost:5173
npm run dev:runner          # воркер очереди запусков
```

В Windows всё это делает `start-dev.cmd` (остановка — `stop-dev.cmd`), логи пишутся в `logs\`.

## Видеосвязь

WebRTC напрямую между браузерами. В каждой паре предложение делает одна сторона и сразу заводит аудио- и
видеоканал; камера, микрофон и экран подключаются через `replaceTrack`, без пересогласования —
поэтому встречных предложений (glare) не бывает. Сигнальный сервер — WebSocket
`/ws/rooms/<sessionId>` в API: он пересылает SDP и ICE-кандидаты и выдаёт временные учётные данные
TURN (HMAC-SHA1, схема coturn `use-auth-secret`, срок 6 часов). TURN/STUN — coturn из `docker-compose.yml`.

Чтобы проверить работу через TURN, добавьте к адресу комнаты `?relay=1` — соединение пойдёт только через
ретранслятор. В консоли браузера `await __lcpRtc()` показывает состояние соединений и выбранный путь
(`host`, `srflx` или `relay`).

Параметры адреса для отладки: `?fakemedia=1` — синтетические камера и микрофон (для браузеров без
устройств и автотестов), `&mediadelay=3000` — имитация медленного запуска камеры.

## Песочница

Код запускается в одноразовом Docker-контейнере: без сети, файловая система только для чтения
(кроме tmpfs `/sandbox` и `/tmp`), пользователь `nobody`, `--cap-drop ALL`, лимиты 256 МБ памяти,
0,5 CPU, 64 процесса (128 для Java), 10 с на запуск, 1 МБ вывода.

```bash
npm run images:build -w @lcp/runner      # собрать образы python / node / java / cpp
npm run test:security -w @lcp/runner     # 17 сценариев: обычные программы и атаки
npm run try -w @lcp/runner -- file.py --stdin "1 2"
```

В Windows: `test-sandbox.cmd`. Для Java класс должен называться `Main`.

## Тесты

| Уровень | Что проверяет | Команда | Windows |
| --- | --- | --- | --- |
| Unit (Vitest) | сравнение вывода, статусы запусков, TURN-креды, AuthGuard, утилиты UI — 26 тестов | `npm test` | `test-all.cmd` |
| Песочница | 17 сценариев: 4 языка, бесконечный цикл, 1 ГБ памяти, fork-бомба, сеть, запись в систему, root, огромный вывод | `npm run test:security -w @lcp/runner` | `test-sandbox.cmd` |
| API | 28 шагов от регистрации до отчёта, включая отказы в доступе | `npm run test:smoke -w @lcp/api` | `test-api.cmd` |
| E2E (Playwright) | два браузера проходят собеседование целиком: код, тесты, чат, видео (фейковая камера), отчёт | `npm run test:e2e` | `test-e2e.cmd` |

Всё это на каждый push запускает GitHub Actions (`.github/workflows/ci.yml`).

## Продакшен-сборка

```bash
npm run images:build -w @lcp/runner                 # образы песочниц на хосте
docker compose -f docker-compose.prod.yml up -d --build
# сайт: http://localhost:8080 (WEB_PORT), демо: demo@livecode.local / demo12345
```

Стенд: `web` (nginx: статика + прокси `/api`, `/yjs`, `/ws`), `api` (миграции при старте),
`runner` (запускает песочницы через Docker хоста), `postgres`, `redis`, `coturn`.
Для сервера задайте `JWT_SECRET`, `JWT_REFRESH_SECRET`, `TURN_SECRET`, `POSTGRES_PASSWORD`,
`APP_URL`, `TURN_EXTERNAL_IP` и `SEED_DEMO=false`; для WebRTC в интернете нужен HTTPS.

В Windows: `test-prod.cmd` собирает стенд и проверяет на нём API.

## Этапы

1. [x] Проектный документ и дизайн экранов
2. [x] Каркас проекта: монорепо, Docker Compose, Git
3. [x] Песочница для запуска кода
4. [x] Бэкенд: аутентификация, задачи, комнаты, тесты
5. [x] Интерфейс и совместный редактор (Monaco + Yjs)
6. [x] Видеосвязь (WebRTC + coturn)
7. [x] Тесты, продакшен-сборка в Docker, CI

Подробности — в [docs/README.md](docs/README.md).
