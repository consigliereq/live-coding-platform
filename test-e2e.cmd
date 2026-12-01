@echo off
rem Только e2e-тест (dev-серверы должны быть запущены). Результат: logs\e2e.log
chcp 65001 >nul
cd /d "%~dp0"
if not exist logs mkdir logs
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\wait-dev.ps1
call npm run test:e2e > logs\e2e.log 2>&1
if errorlevel 1 (echo e2e упал) else (echo e2e прошёл)
echo Результат: logs\e2e.log
pause
