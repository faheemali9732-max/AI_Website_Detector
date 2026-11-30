# AI Website Detector — Deployment, Backup & Rollback Guide

## Containerized Deployment (Docker Compose)
1. Populate production values in `backend\.env` (`NODE_ENV=production`, strong JWT/CSRF secrets, `MONGO_URI`, `COOKIE_SECURE=true`, `ALLOW_DEV_OTP_PREVIEW=false`, SMTP/Twilio credentials).
2. Build and launch:
   ```cmd
   docker compose up -d --build
   ```
3. Verify health probes:
   - `GET /api/v1/health` and `GET /api/v1/ready`
   - `GET http://localhost:8000/health`

## MongoDB Atlas & Backups
- Configure `MONGO_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/ai_website_detector`.
- Enable continuous automated snapshots in MongoDB Atlas or schedule `mongodump --uri="..." --archive=backup.gz --gzip`.

## Rollback Procedure
1. Stop current containers or release: `docker compose down`
2. Check out the last verified Git tag/checkpoint (`git checkout <stable-tag>`)
3. Restore database snapshot if schema migration occurred (`mongorestore --archive=backup.gz --gzip`)
4. Rebuild and restart services: `docker compose up -d --build`
