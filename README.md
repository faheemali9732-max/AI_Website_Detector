# AI Website Detector — Version 1.0

**Detect. Verify. Protect.**

A full-stack AI cybersecurity, fraud detection, live barcode/QR scanning, and digital verification platform built with React, Vite, Tailwind CSS, Node.js/Express, MongoDB Atlas, Socket.IO, and a Python Flask Machine Learning & Computer Vision microservice.

---

## Core Capabilities

- **Email-Only Authentication & Account Security:** Email registration with real SMTP OTP verification, timed OTP expiry, `bcryptjs` password hashing, HttpOnly JWT access/refresh cookie rotation, signed double-submit CSRF protection, Chrome Password Manager `autocomplete` semantics (`username`, `current-password`, `new-password`), Show/Hide password toggles, and 3-step email password recovery.
- **Website, Link & Domain Intelligence:** SSRF- and DNS-rebinding-protected passive scanning, TLS/SSL inspection, DNS/RDAP lookups, security header audits, brand impersonation checks, Google Safe Browsing / VirusTotal / URLhaus / AbuseIPDB integration, and Python ML phishing prediction.
- **Live Camera Scanner, GS1 Data Matrix & Global Product Intelligence:** Automatic real-time stream decoding (native `BarcodeDetector`, `@zxing/library`, `jsQR`) supporting QR Code, EAN-8, EAN-13, UPC-A, UPC-E, ISBN, GS1 Data Matrix, GS1-128, Code 128, Code 39, ITF, PDF417, and Aztec. Extracts GS1 Application Identifiers (`00`, `01`, `02`, `10`, `11`–`17`, `21`, `30`, `310n`, `414`, `422`), queries GTIN-14 and GTIN-13 equivalent candidates across Open Food Facts, Open Beauty Facts, Open Products Facts, UPCitemdb, Google Books, Open Library, OpenFDA, and an admin-only catalog without fabricating missing attributes.
- **Pakistani Utility Bill, OCR & AI Grounding:** Client-side Tesseract OCR + preprocessing for packaging labels and Pakistan electricity/gas/water bills (sensitive bills remain local unless external AI processing is explicitly consented), plus Gemini AI grounded explanations with bounded fallback when unavailable.
- **Progressive Web App (PWA) & Responsive Cross-Device UI:** Responsive mobile drawer sidebar, touch-friendly scanner controls, offline connectivity notice, installable web manifest, PNG/SVG icons, and static-only service worker (never caches `/api/` responses or tokens).
- **Permanent Windows Startup & Health Supervision:** Background process supervisor (`scripts/supervisor.js`) managing controlled startup sequencing, duplicate prevention, exponential-backoff crash recovery, intentional Stop suspension, and desktop one-click launchers without requiring VS Code.

---

## Project Architecture

```text
AI_Website_Detector/
├── frontend/       # React + Vite + Tailwind CSS + Redux Toolkit + TanStack Query + PWA (:5173)
├── backend/        # Node.js + Express + Mongoose + Socket.IO + Swagger (:5000)
├── ai_engine/      # Python Flask ML & CV Microservice (:8000)
├── database/       # Migration & seed utilities
├── datasets/       # Cleaned ML datasets & documentation
├── documentation/  # Version 1.0 Guide, Architecture, Schema, Security & Setup docs
├── scripts/        # Supervisor daemon, health check, setup & shortcut installers
└── tests/          # Playwright end-to-end test suite
```

---

## One-Click Startup & Windows Management

- `start-project.bat` (`--open` to launch Chrome once HTTP 200 ready)
- `stop-project.bat` (stops only managed AI Website Detector processes; pauses auto-recovery)
- `restart-project.bat` (`--open` optional)
- `status-project.bat` (displays live supervisor state + HTTP status of all 4 health endpoints)
- `setup-project.bat` (reinstalls lockfile deps, preserves existing `.env`, registers non-admin auto-startup task & Desktop launchers)
- `backup-project.bat` (runs secret audit, ESLint, backend & frontend tests before pushing cleanly to `origin/main`)
- `update-project.bat` (fast-forwards from GitHub `origin/main`, updates deps, rebuilds, and restarts services)

For full installation, health supervision, cloud deployment, API integration, security, troubleshooting, and GitHub recovery documentation, see [documentation/VERSION_1_0_RELEASE_GUIDE.md](documentation/VERSION_1_0_RELEASE_GUIDE.md).
