@echo off
chcp 65001 > nul
cd /d "%~dp0"
echo === 阳间斗技·本地版 ===
echo.
echo   [1] 只启动看板（用现有 data\agg.json）
echo   [2] 先重建聚合，再启动（跑了新的采集后用这个）
echo.
set /p c=请选择 [1/2]:
if "%c%"=="2" (
  echo 正在重建聚合...
  node scripts\build-agg.mjs
)
start "" http://127.0.0.1:7311
node server.mjs
pause
