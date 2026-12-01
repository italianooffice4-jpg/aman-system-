@echo off
cd /d "%~dp0"
title Aman System - Install
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed. Download the LTS version from https://nodejs.org then run this file again.
  pause
  exit /b 1
)
echo Installing dependencies (needs internet, one time only)...
echo This installs the exact versions from package-lock.json, then builds the interface.
call npm ci
if errorlevel 1 (
  echo.
  echo Install failed. Check the error above, then check your internet connection and try again.
  echo If the interface build failed, the install stops here on purpose - do not run 2-run.bat.
  pause
  exit /b 1
)
echo.
echo Done. Now run 2-run.bat to start the program.
pause
