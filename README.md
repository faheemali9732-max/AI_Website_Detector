# AI Website Detector — Version 1.0

**Detect. Verify. Protect.**

A full-stack AI cybersecurity, fraud detection, and digital threat verification platform built with React 18, Vite, Tailwind CSS, Node.js/Express, MongoDB Atlas, Socket.IO, and a Python Flask Machine Learning & Computer Vision microservice, paired with a Chrome & Edge Manifest V3 Browser Extension.

---

## Core Capabilities

### 1. Authentication, Privacy & Access Security
- **Email-Only Registration & Verification:** Real SMTP/HTTPS email OTP delivery (`RESEND_API_KEY` / `BREVO_API_KEY` / Nodemailer SMTP), timed OTP expiry & resend throttling, and 3-step email password recovery.
- **Session & Request Defense:** `bcryptjs` password hashing, HttpOnly JWT access/refresh token rotation, signed double-submit CSRF protection (`awd_csrf` / `X-CSRF-Token`), Chrome Password Manager `autocomplete` compatibility, Show/Hide password toggles, and SSRF + DNS rebinding guards (`assertSafeExternalUrl`).

### 2. Core & Web Intelligence Scanners (21 Protected Features + 10 Capabilities)
- **Universal AI Scanner & AI Security Assistant:** Auto-dispatches URLs, shortened links, domains, phone numbers, emails, suspicious texts, and evidence screenshots with deterministic explainability and optional Gemini AI insight.
- **Website, Link, Domain, Fake Login, Visual Clone & Redirect Analysis:** Passive TLS/SSL certificate inspection, DNS records, RDAP age lookups, security headers, ML phishing prediction (`scikit-learn`), fake login / credential form inspection, passive obfuscated script & hidden iframe detection, full redirect-chain domain tracking, and computer-vision **Website Visual Clone Detection** (perceptual pHash/dHash, 32×32 structural layout correlation, header logo region similarity, RGB color palette distribution, and domain-consistency verification).
- **Website Historical Intelligence:** Aggregated historical timeline combining MongoDB scan trends, RDAP registration dates, Certificate Transparency logs (`crt.sh`), and Wayback CDX snapshots.
- **Website IP & Geo-Location Intelligence:** SSRF-protected server IPv4/IPv6/PTR resolution, CDN/shared-hosting detection, ASN/ISP & RDAP netblock metadata (`ipwho.is` + `rdap.org/ip`), and claimed-country comparison without collecting browser GPS or penalizing international hosting.
- **Automatic Website Monitoring:** Consent-gated background rescanning (`MonitoredSite`), risk-shift & SSL-expiry tracking, pause/resume controls, and real-time in-app Socket.IO + email alerts.
- **Shopping, Reviews, Payment, Comms, Files & Pakistan Intelligence:** Shopping Scam Detector, Fake Review Detector, Payment Safety Checker, Live QR Code Scanner (real-time webcam stream decoding), Email `.eml` & header audit, SMS/WhatsApp Detector (English, Urdu script & Roman Urdu across JazzCash/Easypaisa/banking/NADRA/courier scams), Conversation Analyzer, Phone Number Checker, Data Breach Checker, File Scanner, Document Fraud, Social Media, Job & Investment Scam Detectors.

### 3. Workspace, Cross-Device UI & Browser Extension
- **Workspace Modules:** Threat Watchlist, Scan History & Export (PDF, CSV, JSON, secure read-only share links), Community Scam Reports, Real-time Notifications, User Settings, Help Center, and RBAC Admin Panel.
- **Chrome & Microsoft Edge Manifest V3 Extension (`extension/`):** Minimal `["activeTab", "storage"]` permissions, instant offline URL structural risk inspection, configurable HTTPS/localhost backend endpoints, explicit cloud-scan consent checkbox, loading states, and one-click navigation to full scan reports.
- **Responsive Design & PWA:** Tested across `320px`–`3840px` viewports, portrait/landscape orientations, and Playwright Chromium, Google Chrome, Microsoft Edge, Mozilla Firefox, and Apple WebKit engines.

---

## Project Architecture

```text
AI_Website_Detector/
├── frontend/       # React 18 + Vite + Tailwind CSS + Redux Toolkit + TanStack Query + PWA (:5173)
├── backend/        # Node.js + Express + Mongoose + Socket.IO + Swagger (:5000)
├── ai_engine/      # Python Flask ML & CV Microservice (:8000)
├── extension/      # Chrome & Microsoft Edge Manifest V3 Browser Extension
├── database/       # Migration & seed utilities
├── datasets/       # Versioned ML training datasets & evaluation reports
├── documentation/  # Release guide, architecture, schema, security & deployment docs
├── scripts/        # Supervisor daemon, health check, setup & test orchestration
└── tests/          # Playwright E2E test suite
```

---

## Installation & Quick Start

### Prerequisites
- Node.js `>=20.0.0` and npm
- Python `>=3.10` (`pip install -r ai_engine/requirements.txt`)
- MongoDB Atlas URI (`MONGO_URI`) or local MongoDB (dev fallback supported via `MONGO_MEMORY_FALLBACK=true`)

### Setup & Environment Configuration
1. Copy placeholder environment templates (never commit real `.env` files):
   - Root `.env.example` -> `.env`
   - `backend/.env.example` -> `backend/.env`
   - `frontend/.env.example` -> `frontend/.env`
   - `ai_engine/.env.example` -> `ai_engine/.env`
2. Install dependencies:
   ```bash
   npm run install:all
   ```
3. Run development servers (`frontend :5173`, `backend :5000`, `ai_engine :8000`):
   ```bash
   npm run dev
   ```
   Or on Windows using one-click management scripts (`start-project.bat`, `stop-project.bat`, `restart-project.bat`, `status-project.bat`).

---

## Chrome & Microsoft Edge Extension Installation
1. Start AI Website Detector locally or deploy your backend over HTTPS.
2. Open `chrome://extensions` (Google Chrome) or `edge://extensions` (Microsoft Edge).
3. Enable **Developer mode**.
4. Click **Load unpacked** and select `D:\Projects\AI_Website_Detector\extension`.
5. Click the extension icon on any `http://` or `https://` tab for offline inspection, configure your endpoint under *Backend & App Endpoint Settings* if needed, grant consent, and click **Run Deep Cloud Scan** (requires an active signed-in session in the web app).

---

## Testing, Production Build & Health Checks

```bash
npm run lint          # ESLint across backend & frontend
npm test              # Backend (Vitest) + Frontend (Vitest) + AI Engine (pytest)
npm run build         # Vite production bundle -> frontend/dist/
npm run test:e2e      # Playwright E2E (auth journey, Chrome autofill, live QR camera)
npm run health        # Verify backend /health, /ready, ai_engine /health, and frontend /
```

---

## Production Deployment Preparation (`render.yaml`)
- **Frontend:** Static site built from `frontend/` (`dist/`), with `VITE_API_BASE_URL` and `VITE_SOCKET_URL` pointing to the backend HTTPS URL.
- **Backend API:** Node Express service (`node src/server.js`) with `COOKIE_SECURE=true`, `COOKIE_SAME_SITE=none`, `CORS_ALLOWED_ORIGINS`, `EMAIL_PROVIDER=auto` (HTTPS Resend/Brevo on port 443 when SMTP ports 25/465/587 are blocked), and `AI_INTERNAL_SECRET`.
- **AI Engine:** Python Flask WSGI service started via `gunicorn --bind 0.0.0.0:$PORT --workers 1 --threads 4 --timeout 60 "app:create_app()"`.

See [documentation/VERSION_1_0_RELEASE_GUIDE.md](documentation/VERSION_1_0_RELEASE_GUIDE.md) and the release audit reports in the project root for detailed verification evidence, rollback instructions, security hardening notes, and known limitations.
