@echo off
rem Сборка образов песочницы и прогон тестов безопасности.
rem Результат: logs\sandbox-test.log (сборка: logs\sandbox-build.log)
chcp 65001 >nul
cd /d "%~dp0"
if not exist logs mkdir logs

docker info >nul 2>&1
if errorlevel 1 (
  echo Docker не запущен. > logs\sandbox-test.log
  echo Docker не запущен. Запусти Docker Desktop и попробуй снова.
  pause
  exit /b 1
)

echo [1/3] Устанавливаю зависимости...
call npm install > logs\install.log 2>&1

echo [2/3] Собираю образы песочницы (первый раз несколько минут)...
call npm run images:build -w @lcp/runner > logs\sandbox-build.log 2>&1

echo [3/3] Прогоняю тесты безопасности...
call npm run test:security -w @lcp/runner > logs\sandbox-test.log 2>&1

echo.
type logs\sandbox-test.log
echo.
echo Готово. Результаты в logs\sandbox-test.log
pause
