@echo off
setlocal
cd /d "%~dp0"
title AI Website Detector - Restart

set OPEN_FLAG=
for %%A in (%*) do (
  if /i "%%~A"=="--open" set OPEN_FLAG=--open-browser
  if /i "%%~A"=="--open-browser" set OPEN_FLAG=--open-browser
)

echo [AI Website Detector] Restarting services and waiting for HTTP 200 readiness...
node "%~dp0scripts\supervisor.js" restart %OPEN_FLAG%
endlocal & exit /b %ERRORLEVEL%
