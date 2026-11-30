# AI Website Detector — MongoDB & Mongoose Database Documentation

All schemas reside in `backend/src/models/`. Supports local MongoDB (`mongodb://127.0.0.1:27017/ai_website_detector`) and MongoDB Atlas (`mongodb+srv://...`).

| Collection | Model File | Key Indexes & TTL | Purpose |
| :--- | :--- | :--- | :--- |
| `users` | `User.js` | Unique sparse `email`, `phone`, `googleId`; `{ status, role }` | User accounts, bcrypt hashes (`select: false`), lockouts |
| `otpverifications` | `OTPVerification.js` | TTL on `expiresAt`; `{ identifier, purpose, createdAt }` | Hashed 6-digit OTPs, attempt limits, cooldowns |
| `captchachallenges` | `CaptchaChallenge.js` | Unique `challengeId`; TTL on `expiresAt` | Single-use SVG & accessible math CAPTCHAs |
| `sessions` | `Session.js` | Unique `refreshTokenHash`; TTL on `expiresAt` | Active refresh sessions & revocation |
| `passwordresets` | `PasswordReset.js` | Unique `tokenHash`; TTL on `expiresAt` | Single-use password recovery tokens |
| `scans` | `Scan.js` | `{ userId, createdAt: -1 }`, `{ userId, scanType, riskCategory }` | Scan index, score, category, favorite status |
| `scanresults` | `ScanResult.js` | Unique `scanId` | Explainable factors, sources, model versions, limitations |
| `websiteanalyses` | `WebsiteAnalysis.js` | `scanId`, `domain` | Detailed SSL, DNS, RDAP, headers, ML output |
| `linkanalyses` | `LinkAnalysis.js` | `scanId` | Expanded URLs, redirect chains, query params |
| `productverifications` | `ProductVerification.js` | `scanId` | Barcode validation & counterfeit verdicts |
| `pricecomparisons` | `PriceComparison.js` | `scanId`, `query` | Price anomalies & fake discount flags |
| `pricehistories` | `PriceHistory.js` | `{ productKey, observedAt: -1 }` | Observed historical retailer prices |
| `watchlists` | `Watchlist.js` | Unique `{ userId, target }` | Monitored domains, products, sellers, phones |
| `phonereports` | `PhoneReport.js` | Unique `{ normalizedPhone, reportedBy }` | Community phone spam reports |
| `scamreports` | `ScamReport.js` | `{ normalizedTarget, category }` | Moderated community scam reports |
| `notifications` | `Notification.js` | `{ userId, isRead, createdAt: -1 }` | Real-time Socket.IO & persisted alerts |
| `usersettings` | `UserSettings.js` | Unique `userId` | Theme, EN/UR language, currency, privacy |
| `auditlogs` | `AuditLog.js` | TTL 90 days on `createdAt` | Security & admin audit trail |
| `feedbacks` | `Feedback.js` | `userId` | User ratings & accuracy feedback |
| `apiusages` | `APIUsage.js` | TTL 30 days on `createdAt` | External provider latency & error metrics |
| `modelversions` | `ModelVersion.js` | Unique `{ modelName, version }` | Trained AI model metadata & metrics |
