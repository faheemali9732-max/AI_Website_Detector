@echo off
setlocal
cd /d "%~dp0"
title AI Website Detector - Update & Sync

echo [1/4] Fetching latest verified updates from GitHub origin/main...
git fetch origin || exit /b 1
git pull --ff-only origin main || (
  echo [WARN] Local uncommitted edits or diverged history detected. Resolve before pulling.
  exit /b 1
)

echo [2/4] Refreshing dependencies from lockfiles...
call npm --prefix backend ci || exit /b 1
call npm --prefix frontend ci || exit /b 1
set PY_CMD=py
where py >nul 2>&1 || set PY_CMD=python
%PY_CMD% -m pip install -r "%~dp0ai_engine\requirements.txt"

echo [3/4] Rebuilding frontend bundle...
call npm --prefix frontend run build || exit /b 1

echo [4/4] Restarting supervised services...
node "%~dp0scripts\supervisor.js" restart
endlocal & exit /b 0
