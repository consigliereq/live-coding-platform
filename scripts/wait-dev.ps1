# Ждёт, пока API и фронтенд начнут отвечать (до 3 минут).
$deadline = (Get-Date).AddMinutes(3)
while ((Get-Date) -lt $deadline) {
  try {
    $api = Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 http://localhost:3000/api/health
    $web = Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 http://localhost:5173/
    if ($api.StatusCode -eq 200 -and $web.StatusCode -eq 200) { Write-Output 'dev ready'; exit 0 }
  } catch { }
  Start-Sleep -Seconds 2
}
Write-Output 'dev not ready'
exit 1
