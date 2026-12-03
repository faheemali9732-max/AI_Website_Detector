@echo off
setlocal
cd /d "%~dp0"
title AI Website Detector - Startup

set OPEN_FLAG=
set QUIET_FLAG=
for %%A in (%*) do (
  if /i "%%~A"=="--open" set OPEN_FLAG=--open-browser
  if /i "%%~A"=="--open-browser" set OPEN_FLAG=--open-browser
  if /i "%%~A"=="--silent" set QUIET_FLAG=1
)

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js is not installed or missing from PATH.
  if not defined QUIET_FLAG pause
  exit /b 1
)

echo [AI Website Detector] Starting supervised services: AI Engine :8000, Backend :5000, Frontend :5173
node "%~dp0scripts\supervisor.js" start %OPEN_FLAG%
set EXIT_CODE=%ERRORLEVEL%

if "%EXIT_CODE%"=="0" echo [AI Website Detector] All services are LIVE - HTTP 200 OK. Frontend: http://localhost:5173/
if not "%EXIT_CODE%"=="0" echo [WARN] Some services are still initializing or degraded. Check %~dp0logs\supervisor.log

endlocal & exit /b %EXIT_CODE%
