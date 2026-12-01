@echo off
rem Сборка продакшен-стенда в Docker и проверка API на нём.
rem Dev-окружение останавливается (порты coturn общие). Сайт: http://localhost:8080
rem Результат: logs\prod-test.log (сборка: logs\prod-build.log)
chcp 65001 >nul
cd /d "%~dp0"
if not exist logs mkdir logs

docker info >nul 2>&1
if errorlevel 1 (
  echo Docker не запущен. Запусти Docker Desktop и попробуй снова.
  pause
  exit /b 1
)

echo [1/4] Останавливаю dev-окружение...
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\kill-dev.ps1
docker compose down > nul 2>&1

echo [2/4] Собираю образы песочниц и стенда (первый раз несколько минут)...
call npm run images:build -w @lcp/runner > logs\prod-build.log 2>&1
docker compose -f docker-compose.prod.yml build >> logs\prod-build.log 2>&1
if errorlevel 1 (
  echo Сборка не удалась, см. logs\prod-build.log
  pause
  exit /b 1
)

echo [3/4] Запускаю стенд...
docker compose -f docker-compose.prod.yml up -d --wait >> logs\prod-build.log 2>&1
docker compose -f docker-compose.prod.yml ps > logs\prod-ps.log 2>&1

echo [4/4] Проверяю API на стенде...
set API_URL=http://localhost:8080/api
call npm run test:smoke -w @lcp/api > logs\prod-test.log 2>&1

echo.
type logs\prod-test.log
echo.
echo Стенд работает: http://localhost:8080  (остановить: docker compose -f docker-compose.prod.yml down)
pause
