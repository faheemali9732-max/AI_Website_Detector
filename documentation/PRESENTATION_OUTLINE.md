# AI Website Detector — University Project Presentation Outline

1. **Title Slide:** **AI Website Detector** — *Detect. Verify. Protect.*
2. **Problem Statement:** Rise of HTTPS phishing sites, fake e-commerce discounts, OTP/WhatsApp social engineering in English & Urdu/Roman Urdu, counterfeit goods, and synthetic media.
3. **System Architecture:** React + Vite + Redux Toolkit + TanStack Query (:5173) ↔ Express + Mongoose + Socket.IO (:5000) ↔ Python Flask ML & CV Microservice (:8000) ↔ MongoDB (21 schemas).
4. **Cybersecurity Design:** SSRF & DNS-rebinding defense, HttpOnly JWT + refresh rotation, signed CSRF double-submit cookies, NoSQL sanitization, quarantined file hashing, k-anonymity password breach checks, RBAC & IDOR checks.
5. **AI & Machine Learning Pipeline:** Dataset cleaning, 18-feature URL extraction + TF-IDF multilingual text pipeline, model comparison (Logistic Regression, Decision Tree, Random Forest, Gradient Boosting, XGBoost), explainable risk scoring (0–100 + Inconclusive).
6. **Live Demo Flow:** Landing Page → Register (CAPTCHA + OTP) → Login (Browser Autofill) → Dashboard (Real MongoDB Charts) → Website/Link/Price/SMS/QR Scans → Export PDF/CSV/JSON → Admin Panel.
7. **Testing & Limitations:** Automated unit/integration/security tests (`vitest`, `supertest`, `pytest`, Playwright E2E) + honest isolation of unconfigured external commercial APIs.
