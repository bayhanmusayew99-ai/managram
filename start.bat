@echo off
chcp 65001 >nul
cd /d "%~dp0"
title ManaGram - Telegram meňzeş platforma

where node >nul 2>nul
if errorlevel 1 (
  echo [HATA] Node.js tapylmady. https://nodejs.org sahypasyndan Node.js 18+ gurnaweriň.
  pause
  exit /b 1
)

echo ManaGram işe girizilýär...  http://localhost:5173
start "" /b cmd /c "timeout /t 2 >nul & start http://localhost:5173"
node server.js
pause
