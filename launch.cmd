@echo off
setlocal
cd /d "%~dp0"
where.exe node >nul 2>nul
if errorlevel 1 (
  echo Node.js 22 or newer is required for the optional API mode. Offline HTML works without Node.js.
  pause
  exit /b 1
)
node "bridge.cjs" --open --prompt
if errorlevel 1 pause
