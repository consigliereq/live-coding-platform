# Останавливает node-процессы этого проекта (API, сайт, runner) от прошлого запуска.
# Ищем по командной строке: в Windows 11 окна cmd живут внутри «Терминала», и поиск по заголовку окна не работает.
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$procs = Get-CimInstance Win32_Process -Filter "Name='node.exe'" |
  Where-Object { $_.CommandLine -and $_.CommandLine.Contains($root) }
foreach ($p in $procs) {
  Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
}
if ($procs) { Write-Output "Остановлено процессов: $(@($procs).Count)" }
