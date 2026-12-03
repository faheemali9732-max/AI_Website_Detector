@echo off
setlocal
cd /d "%~dp0"
title AI Website Detector - Stop

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is required to run stop supervisor cleanly.
  exit /b 1
)

echo [AI Website Detector] Stopping supervised services (unrelated Node/Python/browser apps untouched)...
node "%~dp0scripts\supervisor.js" stop
endlocal & exit /b %ERRORLEVEL%
