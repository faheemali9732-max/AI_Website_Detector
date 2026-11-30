# AI Website Detector — System Architecture

Tagline: **Detect. Verify. Protect.**

## High-Level Architecture
```mermaid
flowchart LR
  User["Browser / Client (React + Redux + TanStack Query :5173)"] -->|"HTTPS / REST + Cookies + CSRF"| API["Node.js + Express API (:5000)"]
  User <-->|"Authenticated Socket.IO"| API
  API -->|"Mongoose ODM"| DB[("MongoDB (:27017 / Atlas)")]
  API -->|"HTTP JSON"| AI["Python Flask AI Engine (:8000)"]
  API -->|"SSRF-Guarded Passive Fetch / TLS / DNS / RDAP"| Web["External Web & Threat Providers"]
  AI -->|"Joblib Pipelines + OpenCV/PIL"| Models[("Trained ML Models")]
```

## Authentication & Session Flow
```mermaid
sequenceDiagram
  participant U as User Browser
  participant B as Express Backend
  participant M as MongoDB
  U->>B: GET /api/v1/auth/captcha
  B->>M: Store hashed SVG + math challenge (5m TTL)
  B-->>U: challengeId + SVG + accessiblePrompt
  U->>B: POST /api/v1/auth/register (form + captcha)
  B->>M: Consume CAPTCHA, store pending User + hashed OTP
  B-->>U: requiresOtpVerification (+ devOtpPreview in dev)
  U->>B: POST /api/v1/auth/verify-otp
  B->>M: Verify OTP hash, activate User
  U->>B: POST /api/v1/auth/login (username, password)
  B->>M: Verify bcrypt hash, create Session
  B-->>U: HttpOnly awd_access + awd_refresh + awd_csrf
```
