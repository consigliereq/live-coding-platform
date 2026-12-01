@echo off
chcp 65001 >nul
cd /d "%~dp0"
taskkill /FI "WINDOWTITLE eq LCP API*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq LCP WEB*" /T /F >nul 2>&1
taskkill /FI "WINDOWTITLE eq LCP RUNNER*" /T /F >nul 2>&1
for /f %%i in ('docker ps -aq --filter label^=lcp.sandbox^=1') do docker rm -f %%i >nul 2>&1
docker compose down
echo Остановлено.
timeout /t 3 >nul
