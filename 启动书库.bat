@echo off
title 墨阁 · 私人书库
cd /d "%~dp0"
echo.
echo   墨阁 · 私人书库
echo.
curl.exe -s -o NUL --max-time 2 "http://127.0.0.1:8787/api/library" >nul 2>&1
if not errorlevel 1 (
  echo   服务已在运行，正在打开浏览器...
  start "" "http://127.0.0.1:8787"
  ping -n 2 127.0.0.1 >nul
  exit
)
echo   正在启动本地服务，浏览器即将自动打开...
echo.
start "墨阁书库服务" cmd /k "node server.js"
ping -n 3 127.0.0.1 >nul
start "" "http://127.0.0.1:8787"
exit
