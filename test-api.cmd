@echo off
rem Подготовка базы и сквозная проверка API.
rem Результат: logs\api-test.log
chcp 65001 >nul
cd /d "%~dp0"
if not exist logs mkdir logs

docker info >nul 2>&1
if errorlevel 1 (
  echo Docker не запущен. Запусти Docker Desktop и попробуй снова.
  pause
  exit /b 1
)
if not exist .env copy .env.example .env >nul

echo [1/5] Останавливаю старые окна API и runner...
taskkill /FI "WINDOWTITLE eq LCP API*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq LCP RUNNER*" /T /F >nul 2>&1

echo [2/5] Устанавливаю зависимости...
call npm install > logs\install.log 2>&1
if errorlevel 1 (
  echo npm install завершился с ошибкой, см. logs\install.log
  pause
  exit /b 1
)

echo [3/5] Поднимаю Postgres и Redis, применяю миграции и демо-данные...
docker compose up -d --wait > logs\infra.log 2>&1
call npm run db:migrate -w @lcp/api -- --name init
call npm run db:seed -w @lcp/api > logs\seed.log 2>&1

echo [4/5] Запускаю API и runner...
start "LCP RUNNER" /min cmd /k "npm run dev:runner > logs\runner.log 2>&1"
start "LCP API" /min cmd /k "npm run dev:api > logs\api.log 2>&1"

echo [5/5] Прогоняю проверку API (до минуты ждём запуска)...
call npm run test:smoke -w @lcp/api > logs\api-test.log 2>&1

echo.
type logs\api-test.log
echo.
echo Готово. Результаты в logs\api-test.log
pause
