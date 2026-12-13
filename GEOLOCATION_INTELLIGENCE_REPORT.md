# AI Website Detector — Website IP & Geo-Location Intelligence Report

**Project:** **AI Website Detector** (*Detect. Verify. Protect.*)  
**Feature Scope:** Newly Approved Independent Module — Server IP & Geo-Location Intelligence  
**Completion Date:** 2026-12-13

---

## 1. Architecture & Components Implemented

- **Backend Service:** [geoLocationService.js](file:///D:/Projects/AI_Website_Detector/backend/src/services/geoLocationService.js) (`lookupWebsiteGeoLocation`, `detectCdnOrProxy`, `clearGeoCache`)
- **API Route & Controller:** `POST /api/v1/scans/geolocation` wired in [scanRoutes.js](file:///D:/Projects/AI_Website_Detector/backend/src/routes/scanRoutes.js) (`requireAuth` + `scanLimiter`) and [scanController.js](file:///D:/Projects/AI_Website_Detector/backend/src/controllers/scanController.js) (`scanWebsiteGeoLocation`)
- **Frontend Module & Navigation:** [GeoLocationPage.jsx](file:///D:/Projects/AI_Website_Detector/frontend/src/pages/scanners/GeoLocationPage.jsx), registered at `/dashboard/geolocation` in [App.jsx](file:///D:/Projects/AI_Website_Detector/frontend/src/App.jsx) and listed under *Web & Domains* in [DashboardLayout.jsx](file:///D:/Projects/AI_Website_Detector/frontend/src/layouts/DashboardLayout.jsx)
- **OpenAPI Docs:** Documented `/scans/geolocation` in [swagger.js](file:///D:/Projects/AI_Website_Detector/backend/src/config/swagger.js)

---

## 2. Supported Capabilities

1. **Input Normalization & SSRF Security Validation:**
   - Accepts website URLs (`https://...`), bare domains (`example.com`), or direct public IPv4/IPv6 addresses (`1.1.1.1`, `8.8.8.8`).
   - Enforces [ssrfGuard.js](file:///D:/Projects/AI_Website_Detector/backend/src/security/ssrfGuard.js) (`assertSafeExternalUrl` and `isBlockedIp`): blocks `127.0.0.1`, `localhost`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.169.254`, `::1`, ULA/link-local IPv6, credentials in URLs, and non-HTTP/HTTPS ports with HTTP `400`.
2. **DNS, Reverse PTR & CDN/Proxy Awareness:**
   - Resolves `IPv4 (A)`, `IPv6 (AAAA)`, and reverse `PTR` records via Node `dns.promises`.
   - Identifies common shared cloud/CDN infrastructure (`Cloudflare`, `Amazon CloudFront / AWS`, `Akamai`, `Fastly`, `Google Cloud`, `Microsoft Azure`, `Vercel`, `Netlify`, `DigitalOcean`, `Imperva/Incapsula`, `Sucuri`) and explicitly clarifies that IP geo-location points to the edge PoP or datacenter rather than a private office or home address.
3. **Free Dual-Provider Lookup + Caching:**
   - Primary IP geo-location via free `https://ipwho.is/<ip>` (no paid API key required).
   - Registry netblock verification via free `https://rdap.org/ip/<ip>` (handle, netblock name, IP range, CIDR, country).
   - Bounded 15-minute in-memory TTL cache per resolved public IP + 4.5-second request timeouts + graceful offline fallback when providers are unreachable or disabled in isolated test runs.
4. **Claimed Location Comparison Without Risk-Score Bias:**
   - Optional `claimedCountry` comparison compares observed server country against claimed business country while setting `fraudPenaltyApplied: false`.
   - Displays an explicit neutral advisory explaining that legitimate businesses routinely use international cloud hosting or CDNs, and preserves Website/Domain/Link risk scoring formulas untouched.
5. **User Privacy Guarantee:**
   - Never requests `navigator.geolocation` or collects user GPS, Wi-Fi, or browser device coordinates.

---

## 3. Automated & Live Verification Results

- **Unit & Integration Tests ([capabilitiesAndGeo.test.js](file:///D:/Projects/AI_Website_Detector/backend/tests/capabilitiesAndGeo.test.js)):**
  - Verified SSRF HTTP `400` blocking across `127.0.0.1`, `10.0.0.1`, `192.168.1.10`, `169.254.169.254`, `http://localhost:5000`, and `::1`.
  - Verified mocked `ipwho.is` + `rdap.org/ip` lookup for `1.1.1.1` with CDN detection (`Cloudflare, Inc.`), claimed country mismatch (`claimedCountry: "Pakistan"` -> `"United States"`) returning `fraudPenaltyApplied: false`, and live API route check (`8.8.8.8`, `HTTP 200`).
- **Frontend Component Tests ([newFeatures.test.jsx](file:///D:/Projects/AI_Website_Detector/frontend/tests/newFeatures.test.jsx)):**
  - Verified privacy notice, input fields, and submit button render cleanly.
- **Live Browser Verification Across 5 Engines:**
  - Interactive lookup for `1.1.1.1` succeeded on live local backend across **Chromium**, **Google Chrome**, **Microsoft Edge**, **Firefox 159.0**, and **WebKit 27.2** returning `PTR Reverse DNS: one.one.one.one`, `ASN: AS13335`, `ISP: Cloudflare, Inc.`, `RDAP Netblock: APNIC-LABS (1.1.1.0 - 1.1.1.255)`, `Country: Australia (AU)`, `Region / City: Queensland / Brisbane`.
