# AI Website Detector — Pre-Enhancement Baseline Manifest

Recorded prior to additive feature enhancements (2026-11-29).

## 1. Recovery Checkpoint Note
- Host environment has no `git` CLI installed (`where.exe git` returned not found).
- Baseline state verified with all tests passing (`5/5` backend, `4/4` frontend, `3/3` AI engine), `0` lint errors, and `vite build` succeeding.
- All existing files, authentication flows, MongoDB collections, and UI/UX design tokens (`#050B18`, `#0B1426`, `#111D32`, `#2563EB`, `#06B6D4`, `#8B5CF6`) remain untouched as the protected baseline.

## 2. Baseline Frontend Routes (`frontend/src/App.jsx`)
- Public: `/`, `/login`, `/register`, `/forgot-password`, `/shared/:token`
- Protected Dashboard (`/dashboard`): `index`, `universal`, `website`, `link`, `domain`, `brand`, `screenshot`, `payment`, `product`, `price`, `shopping`, `reviews`, `phone`, `email`, `message`, `conversation`, `breach`, `password`, `qr`, `file`, `image`, `deepfake`, `document`, `social`, `fakenews`, `job`, `investment`, `assistant`, `community`, `watchlist`, `history`, `history/:id`, `reports`, `notifications`, `settings`, `help`, `admin`.

## 3. Baseline Backend API Endpoints (`/api/v1`)
- Health: `/health`, `/ready`
- Auth: `/auth/captcha`, `/auth/csrf`, `/auth/register`, `/auth/verify-otp`, `/auth/resend-otp`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/forgot-password`, `/auth/verify-recovery-otp`, `/auth/reset-password`, `/auth/me`
- Scans: `/scans/shared/:token`, `/scans/universal`, `/scans/website`, `/scans/link`, `/scans/product`, `/scans/price`, `/scans/shopping`, `/scans/reviews`, `/scans/phone`, `/scans/email`, `/scans/message`, `/scans/qr`, `/scans/file`, `/scans/image`, `/scans/deepfake`, `/scans/fakenews`, `/scans/social`, `/scans/job`, `/scans/investment`, `/scans/payment`, `/scans/domain`, `/scans/breach`, `/scans/password-check`, `/scans/conversation`, `/scans/document`, `/scans/brand`, `/scans/screenshot`, `/scans/history`, `/scans/:id`, `/scans/:id/favorite`, `/scans/:id/share`, `/scans/:id/export`
- Platform & Admin: `/dashboard/stats`, `/users/*`, `/watchlist`, `/notifications`, `/community/*`, `/threat-intel`, `/assistant/chat`, `/feedback`, `/admin/*`

## 4. Baseline Mongoose Schemas (`backend/src/models/`)
`User`, `OTPVerification`, `CaptchaChallenge`, `Session`, `PasswordReset`, `Scan`, `ScanResult`, `WebsiteAnalysis`, `LinkAnalysis`, `ProductVerification`, `PriceComparison`, `PriceHistory`, `Watchlist`, `PhoneReport`, `ScamReport`, `Notification`, `UserSettings`, `AuditLog`, `Feedback`, `APIUsage`, `ModelVersion`.
