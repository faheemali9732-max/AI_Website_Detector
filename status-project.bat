@echo off
setlocal
cd /d "%~dp0"
title AI Website Detector - Status

node "%~dp0scripts\supervisor.js" status
set EXIT_CODE=%ERRORLEVEL%

echo.
echo --- Windows Auto-Start Task ---
schtasks /Query /TN "AI_Website_Detector_AutoStart" /FO LIST 2>nul | findstr /I "TaskName Status Next"
if errorlevel 1 echo Scheduled task AI_Website_Detector_AutoStart not registered yet (run setup-project.bat).

if "%1"=="--pause" pause
endlocal & exit /b %EXIT_CODE%
