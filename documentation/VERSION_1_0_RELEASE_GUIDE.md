# AI Website Detector — Version 1.0 Release, Operations & Recovery Guide

**Project Name:** AI Website Detector  
**Tagline:** Detect. Verify. Protect.  
**Repository:** `https://github.com/faheemali9732-max/AI_Website_Detector` (`main`)

---

## 1. System Architecture

| Layer | Technology | Default Local Port | Health / Readiness Endpoint |
|---|---|---:|---|
| Frontend Web & PWA | React 18, Vite 5, Tailwind CSS, Redux Toolkit, TanStack Query | `5173` | `http://localhost:5173/` |
| Backend REST & Socket API | Node.js 20+, Express, Mongoose (MongoDB Atlas), Socket.IO | `5000` | `http://localhost:5000/api/v1/health` & `/api/v1/ready` |
| AI & Vision Engine | Python 3.12+/Flask, scikit-learn, Pillow, joblib | `8000` | `http://localhost:8000/health` |
| Database | MongoDB Atlas (isolated in-memory MongoDB during test suites) | Cloud SRV | Reported by `/api/v1/ready` |
| Background Supervisor | `scripts/supervisor.js` (zero external dependencies) | N/A | `node scripts/supervisor.js status` |

---

## 2. Fresh Installation & Migration to Another Computer

1. **Prerequisites:** Node.js `>= 20`, Python `3.11+` (`py` or `python`), Git, and Google Chrome (optional for local desktop launch).
2. **Clone Repository:**
   ```cmd
   git clone https://github.com/faheemali9732-max/AI_Website_Detector.git
   cd AI_Website_Detector
   ```
3. **Run One-Time Installer:**
   ```cmd
   setup-project.bat
   ```
   `setup-project.bat` installs lockfile-pinned dependencies (`npm ci`), installs `ai_engine/requirements.txt`, trains ML artifacts if missing, builds `frontend/dist`, creates missing `.env` templates from `.env.example` **without overwriting existing `.env` files**, and registers Desktop shortcuts + Windows auto-startup.
4. **Restore Secure Credentials Before Production Use:**
   When reinstalling on a new machine, securely supply these variables inside `backend\.env` (and hosting dashboards for cloud deployments):
   - `MONGO_URI` (MongoDB Atlas connection string)
   - `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CSRF_SECRET` (64+ char random secrets)
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` (real Gmail/SMTP OTP delivery)
   - Security / AI provider keys: `GEMINI_API_KEY`, `GOOGLE_SAFE_BROWSING_API_KEY`, `VIRUSTOTAL_API_KEY`, `URLHAUS_API_KEY`, `ABUSEIPDB_API_KEY`, `BARCODE_LOOKUP_API_KEY`
   - Cross-origin settings when deployed remotely: `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS`, `VITE_API_BASE_URL`, `VITE_SOCKET_URL`

---

## 3. Automatic Windows Startup, Supervision & One-Click Launchers

### Automatic Logon Startup
- Registered via `scripts/install-startup-and-shortcuts.ps1` as non-administrator Windows Scheduled Task **`AI_Website_Detector_AutoStart`** (`AtLogOn` + 20s delay, Limited interactive token; falls back cleanly to Windows Startup folder shortcut if Scheduled Tasks are restricted).
- Starts services quietly in sequence: **AI Engine (`:8000`) -> Backend API (`:5000`) -> React Frontend (`:5173`)**.

### Desktop Shortcuts
Created on the active user's Desktop with the branded shield icon:
- **`AI Website Detector.lnk`**: Starts/reuses supervised services, waits until all 4 endpoints return HTTP 200, and opens `http://localhost:5173/` cleanly in Google Chrome.
- **`AI Website Detector - Restart.lnk`**: Performs an intentional stop followed by clean startup and browser launch.
- **`AI Website Detector - Stop.lnk`**: Stops managed services and pauses automatic recovery until explicitly started again.

### Manual Windows Commands (Works from Any Directory)
- `start-project.bat` (`--open` to open Chrome, `--silent` for background startup)
- `stop-project.bat`
- `restart-project.bat`
- `status-project.bat`
- `setup-project.bat`
- `backup-project.bat`
- `update-project.bat`

---

## 4. Health Monitoring & Crash Recovery

- **Liveness vs Readiness:**
  - `/api/v1/health` returns `200 OK` when the Express process is alive, along with AI engine and MongoDB status flags.
  - `/api/v1/ready` returns `200 OK` ONLY when MongoDB is connected (`503 DATABASE_NOT_READY` otherwise).
  - Never hardcodes HTTP 200; failures are logged authentically.
- **Supervisor (`scripts/supervisor.js`):**
  - Polls all 4 endpoints every `10s`.
  - Prevents duplicate instances via `logs/supervisor.lock.json` and port checks.
  - Kills **only** managed PIDs tracked in `logs/supervisor.pids.json` — never touches unrelated Node.js, Python, or browser processes.
  - On process crash or persistent unresponsiveness (2+ consecutive failures), restarts only the affected service using exponential backoff (`10s -> 20s -> 40s -> 80s`, max 5 restarts per 10-minute rolling window, 5-minute cooldown if capped).
  - If internet drops temporarily while local processes remain alive, distinguishes network degradation from process crashes without infinite restart loops.
  - Logs persist in `logs/supervisor.log`, `logs/supervisor-status.json`, and `logs/<service>.std{out,err}.log`.
- **Intentional Stop Suspension:** `stop-project.bat` writes `logs/supervisor.stop.flag`, cleanly shutting down services and suspending auto-recovery until `start-project.bat` or `restart-project.bat` is run.

---

## 5. Product, GS1 Data Matrix & API Integrations

- **Live Scanner:** Native `BarcodeDetector`, `@zxing/library`, and `jsQR` operate locally on the video stream independent of external API availability.
- **GS1 Parser (`backend/src/services/gs1ParserService.js`):** Supports `\u001d`, FNC1, symbology prefixes (`]d2`, `]C1`, `]Q3`, `]e0`), parenthesized HRI, leading zeros (e.g., GTIN-14 `08002660023131` -> `8002660023131`), expiry dates, batch/lot, serials, net weight, SSCC, and explicit country code (AI `422`). Never infers manufacturing country from GS1 prefix and clearly labels barcode-encoded fields separately from external catalog verification.
- **Admin Catalog:** Accessible exclusively to `admin` role at `/api/v1/admin/catalog` (`GET`, `POST`, `PATCH`, `DELETE`, `POST /import` for CSV/JSON) and UI panel inside `/dashboard/admin`. Administrator entries carry `sourceType: "admin_entered"` and never spoof external authorities.
- **External Providers:** Open Food Facts, Open Beauty Facts, Open Products Facts, UPCitemdb, OpenFDA, Google Books, Open Library, Google Safe Browsing, VirusTotal, URLhaus, AbuseIPDB, Gemini AI, SMTP. Optional providers with missing credentials or rate limits degrade gracefully with clear status labels (`ok`, `not_found`, `rate_limited`, `unavailable`, `missing_credentials`, `skipped`).

---

## 6. PWA, Cross-Device & Cloud Deployment

- **PWA:** Served with `/manifest.webmanifest`, PNG/SVG icons (`/icon-192.png`, `/icon-512.png`, `/favicon.svg`), standalone installability, offline indicator banner in dashboard layout, and a strict static-only Service Worker (`/sw.js`) that explicitly bypasses `/api/*`, `/socket.io/*`, and authenticated requests.
- **Cloud Deployment Blueprints (Non-Secret):**
  - **Render (`render.yaml`)**: Backend API (`NODE_ENV=production`, `HOST=0.0.0.0`, `MONGO_URI`, `AI_SERVICE_URL`, `CSRF_SECRET`, `GOOGLE_SAFE_BROWSING_API_KEY`, `URLHAUS_API_KEY`), Python AI Engine via Gunicorn (`gunicorn --bind 0.0.0.0:$PORT --workers 2 --timeout 60 "app:create_app()"`), and static frontend build (`VITE_API_BASE_URL`, `VITE_SOCKET_URL`).
  - **Backward-Compatible Env Aliases (`backend/src/config/env.js`):** Also supports `MONGODB_URI`, `AI_ENGINE_URL`, `GOOGLE_SAFE_BROWSING_KEY`, and `URLHAUS_AUTH_KEY`.
  - **Vercel (`frontend/vercel.json`)**: SPA rewrite for Vite frontend.
  - **Docker / Nginx (`docker-compose.yml`, `frontend/Dockerfile`, `frontend/nginx.conf`, `ai_engine/Dockerfile`)**: Reverse proxies `/api/` and WebSocket `/socket.io/` cleanly via same-origin relative production URLs (`/api/v1`, `/socket.io`).
- **HTTPS Requirement for Camera:** Mobile browsers (`Android Chrome`, `iOS Safari`) require HTTPS (`https://...`) or `localhost` to grant `navigator.mediaDevices.getUserMedia` camera permission. Deploy behind TLS (Render/Vercel/Nginx reverse proxy) for remote mobile camera scanning. Localhost stops running when the laptop is switched off; always host on an always-on server/cloud provider for 24/7 availability.

---

## 7. GitHub Backup, CI/CD & Rollback Recovery

- **GitHub Actions (`.github/workflows/ci.yml`):** Enforces zero-secret guard, ESLint, backend/frontend Vitest suites, Python pytest suite, frontend Vite production build, and Playwright end-to-end regression on `main`/`develop`.
- **One-Click Safe Backup (`backup-project.bat`):** Blocks if `.env` or secret files are tracked/staged, runs ESLint + tests first, commits clean diffs, rebases, and pushes to `origin/main`.
- **Emergency Recovery from GitHub:**
  ```cmd
  git clone https://github.com/faheemali9732-max/AI_Website_Detector.git
  cd AI_Website_Detector
  setup-project.bat
  ```
  Restore your saved `.env` credential files, then double-click Desktop **`AI Website Detector`**.

---

## 8. Troubleshooting & Known Limitations

- **Simulated vs Physical Camera:** Automated Playwright/Vitest tests verify frame decoding and stream pipelines using simulated `captureStream` canvases and generated Data Matrix / EAN-13 / QR buffers. Physical camera autofocus/lighting behavior should be visually spot-checked on target laptop/phone hardware.
- **MongoDB Atlas Timeout / Offline:** When offline, `/api/v1/health` reports `200 OK` while `/api/v1/ready` returns `503` until internet connectivity resumes and MongoDB reconnects.
- **Optional Paid/Commercial APIs:** `BARCODE_LOOKUP_API_KEY`, `HIBP_API_KEY`, and commercial GS1 Verified by GS1 APIs require paid subscriptions if enabled; free public registries + Gemini fallback remain operational without them.
- **Frontend Audit Advisory:** `npm --prefix frontend audit --omit=dev` flags transitive `ws` inside `socket.io-client` (`engine.io-client`); Vite bundles only the browser WebSocket client runtime cleanly and does not bundle Node `ws`.
