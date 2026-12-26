@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Bitte Node.js 24 oder neuer installieren.
  pause
  exit /b 1
)
if not exist node_modules (
  call npm ci
  if errorlevel 1 exit /b 1
)
if not exist dist (
  call npm run build
  if errorlevel 1 exit /b 1
)
echo ChessMaster: http://localhost:5173
node server.mjs --production
pause
