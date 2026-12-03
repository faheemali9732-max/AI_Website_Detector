@echo off
setlocal
cd /d "%~dp0"
title AI Website Detector - Safe GitHub Backup

echo [1/4] Checking tracked files for accidental .env secrets...
node -e "const {execSync}=require('child_process'); const files=execSync('git ls-files').toString().split(/\r?\n/).filter(Boolean); const bad=files.filter(f=>/(^|\/)\.env($|\.)/i.test(f)&&!/\.example$/i.test(f)); if(bad.length){console.error('[ABORT] Confidential files tracked:', bad); process.exit(1);} console.log('[OK] Zero secret .env files tracked.');"
if errorlevel 1 exit /b 1

echo [2/4] Running lint & unit quality checks before backup (broken code will NOT be pushed)...
call npm run lint
if errorlevel 1 exit /b 1
call npm --prefix frontend test
if errorlevel 1 exit /b 1
call npm --prefix backend test
if errorlevel 1 exit /b 1

echo [3/4] Staging safe project source changes...
git status --short
git add .gitignore package.json package-lock.json render.yaml README.md *.bat backend/ frontend/ ai_engine/ database/ documentation/ scripts/ tests/ .github/
node -e "const {execSync}=require('child_process'); const staged=execSync('git diff --cached --name-only').toString().split(/\r?\n/).filter(Boolean); const bad=staged.filter(f=>/(^|\/)\.env($|\.)/i.test(f)&&!/\.example$/i.test(f)||/\.(bak|pem|key)$/i.test(f)); if(bad.length){console.error('[ABORT] Unsafe files staged:', bad); execSync('git reset HEAD'); process.exit(1);} console.log('[OK] Staged files passed credential & junk audit:', staged.length);"
if errorlevel 1 exit /b 1

git diff --cached --quiet
if errorlevel 1 (
  for /f %%T in ('powershell -NoProfile -Command "Get-Date -Format yyyy-MM-dd_HHmm"') do set TS=%%T
  git commit -m "backup: verified snapshot %TS%"
) else (
  echo No new source changes to commit - checking remote sync.
)

echo [4/4] Fetching and pushing cleanly to origin/main...
git fetch origin
git pull --rebase origin main
if errorlevel 1 exit /b 1
git push origin main
if errorlevel 1 exit /b 1

echo [SUCCESS] Safe verified backup pushed to GitHub origin/main.
endlocal & exit /b 0
