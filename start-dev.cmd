@echo off
rem Запуск окружения разработки: Docker (Postgres, Redis), API и фронтенд.
rem Логи пишутся в папку logs\, окна API и web остаются открытыми.
chcp 65001 >nul
cd /d "%~dp0"
if not exist logs mkdir logs

echo [1/4] Проверяю Docker...
docker info >nul 2>&1
if errorlevel 1 (
  echo Docker не запущен. Запусти Docker Desktop и попробуй снова. > logs\start.log
  echo Docker не запущен. Запусти Docker Desktop и попробуй снова.
  pause
  exit /b 1
)

if not exist .env copy .env.example .env >nul
rem закрываем окна от прошлого запуска, чтобы порты были свободны
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\kill-dev.ps1
rem prod-стенд занимает те же порты coturn — останавливаем его
docker compose -f docker-compose.prod.yml down >nul 2>&1

echo [2/4] Устанавливаю зависимости...
call npm install > logs\install.log 2>&1

echo [3/4] Поднимаю Postgres и Redis...
docker compose up -d --wait > logs\infra.log 2>&1
call npm run db:deploy -w @lcp/api >> logs\infra.log 2>&1
call npm run db:seed -w @lcp/api >> logs\infra.log 2>&1

echo [4/4] Запускаю API, фронтенд и runner в отдельных окнах...
start "LCP API" /min cmd /c "npm run dev:api > logs\api.log 2>&1"
start "LCP WEB" /min cmd /c "npm run dev:web > logs\web.log 2>&1"
start "LCP RUNNER" /min cmd /c "npm run dev:runner > logs\runner.log 2>&1"

echo Готово. Фронтенд: http://localhost:5173  API: http://localhost:3000/api/health > logs\start.log
echo Готово. Фронтенд: http://localhost:5173  API: http://localhost:3000/api/health
echo Окна LCP API, LCP WEB и LCP RUNNER свёрнуты на панели задач — не закрывай их, пока работаешь.
echo Остановить всё: stop-dev.cmd
timeout /t 10 >nul
rem timeout /t 5 >nul
