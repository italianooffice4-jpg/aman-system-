@echo off
rem Aman System - scanner test. Usage: test-scan.bat      (flatbed)   or   test-scan.bat 1   (feeder)
if "%~1"=="" (set ADF=0) else (set ADF=%~1)
set OUT=%TEMP%\aman-scan-test
if exist "%OUT%" rmdir /s /q "%OUT%"
mkdir "%OUT%"
powershell -NoProfile -ExecutionPolicy Bypass -STA -File "%~dp0scan.ps1" -Mode scan -Adf %ADF% -OutDir "%OUT%" -Dpi 200 -Log "%OUT%\log.txt"
echo.
echo ExitCode=%ERRORLEVEL%
dir "%OUT%"
start notepad "%OUT%\log.txt"
pause
