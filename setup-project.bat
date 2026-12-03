@echo off
setlocal
cd /d "%~dp0"
title AI Website Detector - Setup & Reinstallation

echo ================================================================
echo   AI Website Detector - Version 1.0 Setup & Recovery Installer
echo ================================================================

where node >nul 2>&1 || (echo [ERROR] Node.js 20+ required. & exit /b 1)
where git >nul 2>&1 || (echo [WARN] Git not found in PATH - GitHub backup/update features will require Git.)

if not exist logs mkdir logs

echo [1/6] Installing Node dependencies from lockfiles...
if exist package-lock.json (call npm ci) else (call npm install)
if exist backend\package-lock.json (call npm --prefix backend ci) else (call npm --prefix backend install)
if exist frontend\package-lock.json (call npm --prefix frontend ci) else (call npm --prefix frontend install)

echo [2/6] Checking Python AI Engine dependencies...
set PY_CMD=py
where py >nul 2>&1 || set PY_CMD=python
%PY_CMD% -m pip install -r "%~dp0ai_engine\requirements.txt"

echo [3/6] Preserving existing .env configuration (never overwriting existing files)...
if not exist "%~dp0.env" if exist "%~dp0.env.example" (
  copy "%~dp0.env.example" "%~dp0.env" >nul
  echo   Created root .env from .env.example - fill in required secrets.
)
if not exist "%~dp0backend\.env" if exist "%~dp0backend\.env.example" (
  copy "%~dp0backend\.env.example" "%~dp0backend\.env" >nul
  echo   Created backend\.env from backend\.env.example - fill in MONGO_URI, JWT secrets, and API keys.
)
if not exist "%~dp0frontend\.env" if exist "%~dp0frontend\.env.example" (
  copy "%~dp0frontend\.env.example" "%~dp0frontend\.env" >nul
)
if not exist "%~dp0ai_engine\.env" if exist "%~dp0ai_engine\.env.example" (
  copy "%~dp0ai_engine\.env.example" "%~dp0ai_engine\.env" >nul
)

echo [4/6] Ensuring AI ML models exist...
if not exist "%~dp0models\url_model.joblib" (
  %PY_CMD% "%~dp0ai_engine\training\train_models.py"
) else (
  echo   Existing ML model artifacts preserved in models\.
)

echo [5/6] Building production frontend bundle...
call npm --prefix frontend run build

echo [6/6] Configuring non-admin Windows Auto-Startup Task & Desktop Launchers...
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install-startup-and-shortcuts.ps1"

echo.
echo [SUCCESS] AI Website Detector setup complete.
endlocal & exit /b 0
