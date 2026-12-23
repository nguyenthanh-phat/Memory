@echo off
cd /d "%~dp0"
if not exist node_modules call npm install || exit /b 1
call npm run build || exit /b 1
start "Qua trung hoi uc" /min cmd /c npm run preview
timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:5231/"
