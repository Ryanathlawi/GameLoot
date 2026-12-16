@echo off
rem GamesCollect with a visible console, for troubleshooting.
chcp 65001 >nul
cd /d "%~dp0"
set FGC_DEBUG=1
"%~dp0runtime\gamescollect-engine.exe" "%~dp0app\main.mjs" %*
pause
