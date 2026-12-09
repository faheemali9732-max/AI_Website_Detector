# AI Website Detector — Windows CMD Setup Guide

Follow these steps using **Windows Command Prompt (`cmd.exe`)** inside `D:\Projects\AI_Website_Detector` (or run `setup-project.bat` for automated one-click installation).

## 1. Prerequisites
- Node.js v20+ (`node -v`, `npm -v`)
- Python 3.11+ via `py` launcher (`py --version`)
- MongoDB Community Server (local port `27017`) or MongoDB Atlas URI
  - *Development Fallback:* If local `mongod` is unavailable, keep `MONGO_MEMORY_FALLBACK=true` in `backend\.env` during development to spin up an isolated local `mongodb-memory-server` instance.

## 2. Install All Dependencies
```cmd
npm run install:all
```
Or install per service:
```cmd
npm install
npm --prefix backend install
npm --prefix frontend install
py -m pip install -r ai_engine\requirements.txt
```

## 3. Configure Environment Variables
1. Copy `backend\.env.example` to `backend\.env` and set secure random secrets for `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CSRF_SECRET`, and your `MONGO_URI`.
2. Copy `frontend\.env.example` to `frontend\.env`.
3. Copy `ai_engine\.env.example` to `ai_engine\.env`.

## 4. Train AI Models & Seed Database (Optional)
```cmd
npm run train:ai
npm run seed:db
```

## 5. Run Full Stack in Development Mode
```cmd
npm run dev
```
Default ports:
- **React Frontend:** `http://localhost:5173`
- **Node.js Backend API:** `http://localhost:5000` (Swagger Docs: `http://localhost:5000/api/docs`)
- **Python AI Microservice:** `http://127.0.0.1:8000`

## 6. Run Tests & Health Checks
```cmd
npm run test:backend
npm run test:frontend
npm run test:ai
npm run build
npm run health
```
