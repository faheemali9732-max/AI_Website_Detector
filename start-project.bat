@echo off
cd /d D:\Projects\AI_Website_Detector
start "BACKEND" /min cmd /k "npm --prefix backend run dev"
start "AI ENGINE" /min cmd /k "py ai_engine/app.py"
start "FRONTEND" /min cmd /k "npm --prefix frontend run dev"
