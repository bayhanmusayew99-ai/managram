@echo off
chcp 65001 >nul
cd /d "%~dp0"
title ManaGram tunnel - managramtm.serveousercontent.com
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tunnel.ps1"
echo.
echo Tunnel togtady. Tazeden acmak ucin bu fayla iki gezek basyn.
pause
