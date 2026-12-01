@echo off
rem Unit-тесты и e2e-тест. Dev-серверы перезапускаются сами.
rem Результаты: logs\unit.log и logs\e2e.log
chcp 65001 >nul
cd /d "%~dp0"
if not exist logs mkdir logs

echo [1/5] Останавливаю dev-серверы (иначе Windows не даёт обновить пакеты)...
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\kill-dev.ps1

echo [2/5] Устанавливаю зависимости...
call npm install > logs\install.log 2>&1
if errorlevel 1 (
  echo    npm install завершился с ошибкой, см. logs\install.log
  pause
  exit /b 1
)

echo [3/5] Unit-тесты...
call npm test > logs\unit.log 2>&1
if errorlevel 1 (echo    есть упавшие unit-тесты) else (echo    unit-тесты прошли)

echo [4/5] Браузер для e2e (первый раз скачивается) и запуск dev-серверов...
call npm run install-browsers -w @lcp/e2e > logs\playwright-install.log 2>&1
call start-dev.cmd
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\wait-dev.ps1

echo [5/5] E2E-тест (интервьюер и кандидат в двух браузерах)...
call npm run test:e2e > logs\e2e.log 2>&1
if errorlevel 1 (echo    e2e упал) else (echo    e2e прошёл)

echo.
echo Готово. Результаты: logs\unit.log, logs\e2e.log
pause
