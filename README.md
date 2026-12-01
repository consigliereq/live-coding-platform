# LiveCode — платформа для технических собеседований

Веб-приложение для live coding интервью: общий редактор кода, запуск кода в изолированных
Docker-песочницах, видеосвязь (WebRTC) и автоматический прогон тестов.

> Учебный проект. Статус: этап 6 — видеосвязь.

## Структура

```
apps/
  web/      фронтенд: React + TypeScript + Vite
  api/      бэкенд: NestJS (REST, WebSocket, сигналинг)
  runner/   сервис запуска кода в Docker-песочницах
packages/
  shared/   общие типы (языки, статусы запусков, лимиты)
docs/       проектная документация
docker-compose.yml   Postgres и Redis для разработки
```

## Требования

- Node.js 20+
- Docker Desktop (для Postgres, Redis и песочниц)
- Git

## Запуск для разработки

```bash
cp .env.example .env        # в Windows PowerShell: Copy-Item .env.example .env
npm install
npm run infra:up            # Postgres + Redis в Docker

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

## Этапы

1. [x] Проектный документ и дизайн экранов
2. [x] Каркас проекта: монорепо, Docker Compose, Git
3. [x] Песочница для запуска кода
4. [x] Бэкенд: аутентификация, задачи, комнаты, тесты
5. [x] Интерфейс и совместный редактор (Monaco + Yjs)
6. [x] Видеосвязь (WebRTC + coturn)
7. [ ] Отчёты, тестирование, деплой

Подробности — в [docs/README.md](docs/README.md).
