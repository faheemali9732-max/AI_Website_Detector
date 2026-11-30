# AI Website Detector

**Detect. Verify. Protect.**

An enterprise-grade, full-stack AI cybersecurity, fraud detection, and digital verification platform built with React, Node.js/Express, MongoDB/Mongoose, Socket.IO, and a Python Flask Machine Learning & Computer Vision microservice.

---

## Core Capabilities

- **Authentication & Security:** Server-generated SVG + accessible math CAPTCHA, cryptographically secure 6-digit OTP verification, `bcryptjs` hashing, HttpOnly JWT access/refresh rotation, signed CSRF double-submit cookies, browser password-manager autofill semantics, account lockout, and 3-step password recovery.
- **Website, Link & Domain Intelligence:** SSRF- and DNS-rebinding-protected passive scanning, TLS/SSL certificate inspection, DNS records, RDAP registration age, HTTP security headers, Unicode homograph & brand impersonation detection, redirect chain expansion, bulk link scanning, and ML classification.
- **Shopping & Price Intelligence:** GS1 barcode check-digit validation, counterfeit keyword detection, multi-currency price intelligence (`PKR`, `USD`, `EUR`, `GBP`), fake anchored discount detection, observed price history & forecasting, shopping scam audits, and NLP fake review analysis.
- **Communications & Fraud Scanners:** Phone E.164 validation & community spam lookup, Email header (SPF/DKIM/DMARC) & Reply-To scanner, English/Urdu/Roman-Urdu SMS & WhatsApp scam detector, conversation manipulation analyzer, job/investment/social/payment/fake-news scanners.
- **Media, QR & File Forensics:** Client-side QR image & camera decoding (`jsQR`), quarantined file SHA-256 & magic-byte inspection, EXIF/perceptual-hash/ELA image & synthetic media forensics.
- **Platform Governance:** AI Security Assistant (LLM-configurable with deterministic rule-based fallback), real-time Socket.IO notifications, watchlist, scan history with PDF/CSV/JSON exports, community scam reporting, and RBAC-protected Admin Panel.

---

## Project Architecture

```text
AI_Website_Detector/
├── frontend/       # React + Vite + Tailwind CSS + Redux Toolkit + TanStack Query (:5173)
├── backend/        # Node.js + Express + Mongoose + Socket.IO + Swagger (:5000)
├── ai_engine/      # Python Flask ML & CV Microservice (:8000)
├── database/       # Migration & seed utilities
├── datasets/       # Cleaned ML datasets & documentation
├── documentation/  # Architecture, DB schema, security, setup, and presentation docs
├── scripts/        # Cross-platform installation, testing, and health scripts
└── tests/          # Playwright end-to-end test suite
```

---

## Quick Start (Windows CMD)

1. **Install dependencies:**
   ```cmd
   npm run install:all
   ```
2. **Configure environments:** Copy `.env.example` files in `backend\`, `frontend\`, and `ai_engine\` to `.env` and populate required secrets and `MONGO_URI`.
3. **Train AI models & optionally seed baseline records:**
   ```cmd
   npm run train:ai
   npm run seed:db
   ```
4. **Start all services (Frontend :5173, Backend :5000, AI Engine :8000):**
   ```cmd
   npm run dev
   ```
5. **Run automated tests & build:**
   ```cmd
   npm run test:backend
   npm run test:frontend
   npm run test:ai
   npm run build
   ```

See [documentation/SETUP_WINDOWS_CMD.md](documentation/SETUP_WINDOWS_CMD.md) for detailed instructions and [documentation/FEATURE_COMPLETION_AND_LIMITATIONS.md](documentation/FEATURE_COMPLETION_AND_LIMITATIONS.md) for verified provider status and limitations.
