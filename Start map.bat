@echo off
title Live map
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo   The map needs a free program called Node.js, and this computer does not have it yet.
  echo   Get the version marked LTS from nodejs.org, install it, then double-click this file again.
  echo.
  pause
  exit /b
)
node -e "process.exit(+process.versions.node.split('.')[0]>=20?0:1)"
if errorlevel 1 (
  echo.
  echo   This computer has an older Node.js. The map needs version 20 or newer, from nodejs.org.
  echo.
  pause
  exit /b
)
start "" /min cmd /c "timeout /t 3 >nul & start http://localhost:8124"
node server.js
pause
