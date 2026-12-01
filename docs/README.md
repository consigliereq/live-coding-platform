# Документация

- Проектный документ (требования, архитектура, модель данных, API):
  https://claude.ai/artifact/QKmwcotcQ9W6CoSi3MD1rK
- Дизайн экранов: https://claude.ai/artifact/H9DiLL7d39ZXMnoo1VUUUJ

## Ключевые решения

| Вопрос | Решение |
| --- | --- |
| Язык | TypeScript на фронтенде и бэкенде |
| Структура | npm workspaces (монорепо) |
| Совместное редактирование | Yjs (CRDT) + y-monaco |
| Видео | WebRTC P2P, coturn как TURN |
| Запуск кода | отдельный runner-сервис, Docker без сети, лимиты CPU/памяти/времени |
| Хранение | PostgreSQL (Prisma), Redis (очередь BullMQ, pub/sub) |
