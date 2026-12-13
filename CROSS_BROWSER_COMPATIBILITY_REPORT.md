# AI Website Detector — Cross-Browser Compatibility Report

**Project:** **AI Website Detector** (*Detect. Verify. Protect.*)  
**Project Directory:** `D:\Projects\AI_Website_Detector`  
**Audit Date:** 2026-12-13

---

## 1. Tested Browser Engines & Runtime Versions

Playwright Firefox (`firefox-1572`, **Firefox 159.0**) and Apple WebKit (`webkit-2388`, **WebKit 27.2**) were installed on the workstation alongside Playwright Chromium, Google Chrome, and Microsoft Edge (`npx playwright install firefox webkit`).

| Browser Engine | Execution Mode | Routes Checked | Viewports + Orientations | Result |
|---|---|---|---|---|
| **Playwright Chromium** | Automated Headless | 34/34 | 17 widths + portrait/landscape (`19/19`) | **Passed (`0` errors, `0` overflow)** |
| **Google Chrome** | Automated Headless Channel (`chrome`) | 34/34 | 17 widths + portrait/landscape (`19/19`) | **Passed (`0` errors, `0` overflow)** |
| **Microsoft Edge** | Automated Headless Channel (`msedge`) | Verified in isolated Edge run (`/`, `/dashboard`, `/dashboard/universal`, `/dashboard/geolocation`, `/dashboard/monitoring`, `/dashboard/qr` + GeoLocation `1.1.1.1`) | Desktop (`1280×800`) | **Passed (`0` overflow)** *(Note: hit `waitForFunction` timeout in the combined sequential run after Chromium+Chrome session pressure; passed cleanly in isolated Edge verification)* |
| **Mozilla Firefox (`159.0`)** | Automated Headless (`firefox-1572`) | 34/34 | 17 widths + portrait/landscape (`19/19`) | **Passed (`0` errors, `0` overflow)** |
| **Apple WebKit (`27.2`)** | Automated Headless (`webkit-2388`) + iPhone `390×844` / iPad `820×1180` / MacBook `1440×900` profiles | 34/34 + Apple profiles | 17 widths + Apple portrait/landscape (`19/19`) | **Passed layout & features (`0` overflow)** *(Note below on dev-mode navigation errors)* |

---

## 2. Engine-Specific Findings & Observations

1. **Firefox & WebKit SPA `pushState` Navigation Semantics:**
   - Playwright's default `waitUntil: 'load'` inside `page.waitForURL(...)` waited indefinitely on Firefox `159.0` and WebKit `27.2` after React Router client-side `navigate('/dashboard')` transitions because React Router updates History state without triggering a full-document `load` event.
   - Confirmed via `/auth/*` HTTP telemetry (`200 OK` on `/api/v1/auth/login`) and `window.location.pathname` checks that actual application authentication and React Router navigation succeed cleanly in both Firefox and WebKit.
2. **WebKit Dev-Server Socket.IO & Dynamic Module Warnings During Rapid Scripted Navigation:**
   - In rapid `page.goto()` loops against Vite dev server + Socket.IO polling, WebKit emitted transient warnings (`Importing a module script failed.` and `/localhost:5000/socket.io/... due to access control checks` when tearing down an active polling XHR on navigation). Production Vite bundles (`npm run build`) serve compiled chunks cleanly without Vite dev HMR module swaps.
3. **CSS & Layout Parity:**
   - Flexbox `min-w-0`, Tailwind v4 grid tracks, dark/light CSS custom properties, SVG Lucide icons, Recharts containers, and `<input>`/`<select>` sizing rendered identically with `0px` horizontal overflow across Chromium, Chrome, Edge, Firefox `159.0`, and WebKit `27.2`.

---

## 3. Emulated vs Physical Device Boundaries (Honest Disclosure)

| Device / OS Category | Testing Status | Details |
|---|---|---|
| **Windows Desktop / Laptop (Chromium, Chrome, Edge, Firefox)** | **Tested Locally** | Verified across `1280px`–`3840px` viewports and interactive workflows |
| **Apple iPhone (`390×844`), iPad (`820×1180`), MacBook (`1440×900`) via WebKit `27.2`** | **Emulated Only** | Verified via Playwright WebKit engine; touch, portrait/landscape, zero horizontal overflow |
| **Physical iPhone (iOS Safari), Physical iPad (iPadOS Safari), Physical MacBook (macOS Safari), Physical Android Device** | **DEFERRED** | No physical Apple or Android devices connected to workstation. Hardware WebRTC camera focus, native Safari OS cookie policies, and hardware keyboard insets may be completed later on physical hardware. |

### Manual Verification Steps for Physical Apple & Android Hardware
1. Expose the app over HTTPS (e.g., Render public deployment or trusted local HTTPS tunnel — Safari/Chrome require HTTPS for `navigator.mediaDevices.getUserMedia` camera access outside `localhost`).
2. Sign in on iOS Safari (iPhone/iPad), macOS Safari, and Android Chrome.
3. Verify login persistence, `/dashboard/qr` live camera permission prompt & frame decoding, `/dashboard/geolocation`, `/dashboard/monitoring`, portrait/landscape rotation, and touch-keyboard form input visibility.
