@echo off
setlocal
cd /d "%~dp0"
echo Starting Counter Desk SaaS...
call pnpm start --open
if errorlevel 1 (
  echo.
  echo Counter Desk failed to start. Press any key to close...
  pause >nul
)
