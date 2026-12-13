# AI Website Detector — Performance Audit Report

**Project:** **AI Website Detector** (*Detect. Verify. Protect.*)  
**Audit Date:** 2026-12-13

---

## 1. Optimization Improvements Implemented

1. **Dynamic Code-Splitting for PDF Generation ([ScanResultPanel.jsx](file:///D:/Projects/AI_Website_Detector/frontend/src/components/common/ScanResultPanel.jsx)):**
   - Replaced eager top-level `import { jsPDF } from 'jspdf'` with on-demand dynamic `const { jsPDF } = await import('jspdf')` inside `handleExportPdf`.
   - **Measured Bundle Impact:**
     - `ScanResultPanel` JS chunk before: **`434.03 kB` (`138.27 kB` gzip)**
     - `ScanResultPanel` JS chunk after: **`45.53 kB` (`10.19 kB` gzip)** — **`-89.5%` initial scan report chunk reduction** (`jspdf.es.min` `390.50 kB` + `html2canvas.esm` `201.42 kB` now load only when the user clicks *Export PDF*).
2. **Dynamic Loading for Client OCR ([ocrProcessor.js](file:///D:/Projects/AI_Website_Detector/frontend/src/utils/ocrProcessor.js)):**
   - Replaced static top-level `import { createWorker } from 'tesseract.js'` with dynamic `await import('tesseract.js')` inside `extractTextWithOcr`, keeping Tesseract initialization off initial route load until OCR is actually triggered.
3. **Production Build Time:**
   - Vite production build (`npm run build`, `3061 modules transformed`): **Measured `12.33s`** (improved from `20.35s` in the prior unoptimized run).
4. **Remaining Large Chunk Disclosure:**
   - `ProofPhotoUpload` (`615.20 kB` minified / `174.73 kB` gzip) retains eager imports of `@zxing/browser` / `@zxing/library` / `jsqr` for instant client-side QR/evidence decoding across Evidence-enabled routes; routes without uploads do not load `ProofPhotoUpload`.

---

## 2. Measured Runtime & Service Latency (`scripts/health-check.js` & Benchmark)

| Target Endpoint | Measured Status | Measured Latency | Payload Size |
|---|---|---|---|
| Frontend Vite Preview (`/`) | `200 OK` | `10.11ms` (`4ms` in health check) | `1,345` bytes |
| Backend Health (`/api/v1/health`) | `200 OK` | `20.61ms` (`46ms` cold health check) | `336` bytes |
| Backend Readiness (`/api/v1/ready`) | `200 OK` | `5.47ms` (`3ms` in health check) | `182` bytes |
| Python AI Engine (`/health`) | `200 OK` | `13.42ms` (`11ms` in health check) | `837` bytes |
| AI URL ML Inference (`POST /predict/url`) | `200 OK` | `27.14ms` | `534` bytes |

---

## 3. Caching, Database Indexing & Resource Protections

- **Database Indexes:** Compound unique index `{ userId: 1, domain: 1 }` and scheduler index `{ isActive: 1, nextCheckAt: 1 }` on `MonitoredSite`; indexed `scanId`, `userId`, `scanType`, `riskCategory`, and `createdAt` across `Scan` and `ScanResult`.
- **Caching & Deduplication:** 15-minute bounded in-memory TTL cache per public IP in `geoLocationService.js`; active-check guard set (`activeChecks`) in `websiteMonitoringService.js` preventing concurrent duplicate monitor scans; bounded `history` array (`max 30` entries) per monitored domain.
- **Request Timeouts & File Cleanup:** `3.5s–8s` external HTTP timeouts across Geo-Location, RDAP, Wayback, `crt.sh`, and AI Engine calls; camera `MediaStream` tracks stopped on component unmount/close; quarantined files deleted immediately in `finally` blocks.
