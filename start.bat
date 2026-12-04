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
  echo Installiere Abhaengigkeiten ^(einmalig, ca. 1-2 Minuten^) ...
  call npm install
  if errorlevel 1 ( pause & exit /b 1 )
)
call npm start
