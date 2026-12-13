# AI Website Detector — Security Audit Report

**Project:** **AI Website Detector** (*Detect. Verify. Protect.*)  
**Audit Date:** 2026-12-13  
**Audit Method:** Codebase inspection, automated security integration tests, header/middleware review, and dependency audits (`npm audit`)

---

## 1. Security Control Matrix

| Control Area | Implementation / Location | Observed Verification Status |
|---|---|---|
| **Authentication & Passwords** | Email-only registration, OTP verification/expiry, `bcryptjs` password hashing, `Session` refresh rotation, zero password leakage | **PASSED** (`auth.test.js` + `userJourney.spec.js`) |
| **Authorization & IDOR Prevention** | `requireAuth`, `req.user._id` ownership filters on `/scans/:id`, exports, and `/monitoring/:id`; RBAC `['admin', 'moderator']` on `/admin/*` | **PASSED** (`securityAndScans.test.js` & `evidenceAndVerification.test.js`) |
| **Session Cookies & CSRF** | HttpOnly `awd_access` / `awd_refresh` cookies (`COOKIE_SECURE`, `COOKIE_SAME_SITE`), HMAC-signed double-submit CSRF (`awd_csrf` / `X-CSRF-Token` via timing-safe compare in [csrfMiddleware.js](file:///D:/Projects/AI_Website_Detector/backend/src/security/csrfMiddleware.js)) | **PASSED** |
| **SSRF & DNS Rebinding Guard** | [ssrfGuard.js](file:///D:/Projects/AI_Website_Detector/backend/src/security/ssrfGuard.js) blocks loopback (`127.0.0.0/8`, `::1`), RFC1918 (`10/8`, `172.16/12`, `192.168/16`), CGNAT, link-local (`169.254.169.254`), `.local`/`.internal`, embedded URL creds, and non-80/443 ports at input & every redirect hop | **PASSED** across Website, Link, Geo-Location, History, Monitoring & Visual Clone routes |
| **NoSQL Injection & Request Hardening** | [nosqlSanitize.js](file:///D:/Projects/AI_Website_Detector/backend/src/security/nosqlSanitize.js), parameterized Mongoose queries, regex escaping in history/search, `helmet` CSP & security headers, CORS allowlist | **PASSED** |
| **Quarantined File Upload & Traversal** | [uploadMiddleware.js](file:///D:/Projects/AI_Website_Detector/backend/src/middleware/uploadMiddleware.js) generates randomized hex filenames in isolated `backend/uploads/quarantine/`, enforces MIME/size limits, never executes uploads, and unlinks files in `finally` | **PASSED** |
| **Isolated Visual Clone Execution** | HTML/script inspection (`inspectHtmlPassive`) and image comparison (`/analyze/visual-compare`) run passively without executing untrusted JS inside Express; optional Chromium capture runs in isolated subprocess with SSRF route interception & `javaScriptEnabled: false` | **PASSED** (`capabilitiesAndGeo.test.js`) |
| **AI Microservice Authentication** | Shared `X-AI-Internal-Secret` enforced via `hmac.compare_digest` in [ai_engine/app.py](file:///D:/Projects/AI_Website_Detector/ai_engine/app.py) (`401` on unauthorized calls) | **PASSED** (`test_ai_engine.py`) |
| **Browser Extension Security** | Minimal `["activeTab", "storage"]` permissions, no `<all_urls>`, explicit consent before external API submission, endpoint validator rejects non-HTTPS remote URLs (`validateSecureEndpointUrl`) | **PASSED** |
| **Secret Exposure & Logs** | `.env` files excluded in `.gitignore`, checked in CI workflow (`Guard against committed .env secrets`), dev-only OTP preview disabled outside development | **PASSED** |

---

## 2. Dependency Audit Summary (`2026-12-13`)

- **Production Dependencies (`npm audit --omit=dev`):**
  - Root (`AI_Website_Detector`): **0 vulnerabilities** (`found 0 vulnerabilities`)
  - Backend (`backend/`): **0 vulnerabilities** (`found 0 vulnerabilities`)
  - Frontend (`frontend/`): **0 vulnerabilities** (`found 0 vulnerabilities`)
- **Full Development Tree (`npm audit` including `devDependencies`):**
  - Backend dev tree: **9 advisories** (`3 moderate`, `1 high`, `5 critical`) confined solely to test runner / in-memory DB dev dependencies (`mongodb-memory-server`, `mongodb-memory-server-core`, transitive `mongodb`, `vitest`, `@vitest/mocker`, `tinypool`, `vite`, `vite-node`, `esbuild`).
  - Frontend dev tree: **6 advisories** (`3 moderate`, `1 high`, `2 critical`) confined solely to dev test/bundler dependencies (`vitest`, `@vitest/mocker`, `tinypool`, `vite`, `vite-node`, `esbuild`).
- **Decision:** Neither production service (`npm ci --omit=dev` / Vite static bundle) ships any vulnerable runtime dependency; forced major upgrades (`npm audit fix --force`) were intentionally avoided to preserve test framework compatibility. No Critical or High exploitable runtime vulnerability remains in production code.
