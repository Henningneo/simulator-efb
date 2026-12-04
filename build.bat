@echo off
setlocal
cd /d "%~dp0"
where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js wurde nicht gefunden. Bitte zuerst Node.js LTS installieren: https://nodejs.org
  pause
  exit /b 1
)
if not exist node_modules (
  call npm install
  if errorlevel 1 ( pause & exit /b 1 )
)
echo Baue Installer und portable EXE ...
call npm run dist
if errorlevel 1 ( pause & exit /b 1 )
echo.
echo Fertig. Die Dateien liegen im Ordner "dist".
explorer dist
pause
