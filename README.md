# LiveCode — платформа для технических собеседований

Веб-приложение для live coding интервью: общий редактор кода, запуск кода в изолированных
Docker-песочницах, видеосвязь (WebRTC) и автоматический прогон тестов.

> Учебный проект. Статус: этап 2 — каркас проекта.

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
```

## Этапы

1. [x] Проектный документ и дизайн экранов
2. [x] Каркас проекта: монорепо, Docker Compose, Git
3. [ ] Песочница для запуска кода
4. [ ] Бэкенд: аутентификация, задачи, комнаты, тесты
5. [ ] Совместный редактор (Monaco + Yjs)
6. [ ] Видеосвязь (WebRTC + coturn)
7. [ ] Отчёты, тестирование, деплой

Подробности — в [docs/README.md](docs/README.md).
