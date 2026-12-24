@echo off
setlocal
cd /d "%~dp0"
echo Starting ServiceCard by BrandsPix...
if exist "%LOCALAPPDATA%\pnpm\bin\pnpm.cmd" set "PATH=%LOCALAPPDATA%\pnpm\bin;%PATH%"
where pnpm >nul 2>nul
if %errorlevel%==0 (
  call pnpm start --open
) else (
  where corepack >nul 2>nul
  if %errorlevel%==0 (
    call corepack pnpm start --open
  ) else (
    node scripts/start.mjs --open
  )
)
if errorlevel 1 (
  echo.
  echo ServiceCard failed to start. Press any key to close...
  pause >nul
)
