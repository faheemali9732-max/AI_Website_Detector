# AI Website Detector — Deployment, Backup & Rollback Guide

## Containerized Deployment (Docker Compose)
1. Populate production values in `backend\.env` (`NODE_ENV=production`, `HOST=0.0.0.0`, strong JWT/CSRF secrets, `MONGO_URI` / `MONGODB_URI`, `COOKIE_SECURE=true`, `ALLOW_DEV_OTP_PREVIEW=false`, SMTP credentials).
2. The Python AI Engine container (`ai_engine/Dockerfile`) runs Flask factory `app:create_app()` behind Gunicorn bound cleanly to `0.0.0.0:${PORT:-8000}`.
3. Build and launch:
   ```cmd
   docker compose up -d --build
   ```
4. Verify health probes:
   - `GET /api/v1/health` and `GET /api/v1/ready`
   - `GET http://localhost:8000/health`

## Render & Vercel Cloud Deployment
- `render.yaml` declares canonical env vars (`MONGO_URI`, `AI_SERVICE_URL`, `GOOGLE_SAFE_BROWSING_API_KEY`, `URLHAUS_API_KEY`, `CSRF_SECRET`) while `backend/src/config/env.js` also accepts aliases (`MONGODB_URI`, `AI_ENGINE_URL`, `GOOGLE_SAFE_BROWSING_KEY`, `URLHAUS_AUTH_KEY`).
- Render Python AI service starts with: `gunicorn --bind 0.0.0.0:$PORT --workers 2 --timeout 60 "app:create_app()"`.
- Set `VITE_API_BASE_URL` and `VITE_SOCKET_URL` on static CDN deployments (`frontend/vercel.json` or Render static site); when omitted in Nginx/Docker builds, `frontend/src/services/apiClient.js` and `socketClient.js` resolve to same-origin `/api/v1` and `/socket.io/`.

## MongoDB Atlas & Backups
- Configure `MONGO_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/ai_website_detector`.
- Enable continuous automated snapshots in MongoDB Atlas or schedule `mongodump --uri="..." --archive=backup.gz --gzip`.

## Rollback Procedure
1. Stop current containers or release: `docker compose down`
2. Check out the last verified Git tag/checkpoint (`git checkout <stable-tag>`)
3. Restore database snapshot if schema migration occurred (`mongorestore --archive=backup.gz --gzip`)
4. Rebuild and restart services: `docker compose up -d --build`
