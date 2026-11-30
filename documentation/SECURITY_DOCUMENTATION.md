# AI Website Detector — Security Architecture & Controls

1. **Cross-Site Scripting (XSS)**: Strict React JSX escaping, Helmet Content Security Policy (CSP), and `DOMPurify` readiness for HTML sanitization.
2. **Cross-Site Request Forgery (CSRF)**: Signed double-submit CSRF cookie (`awd_csrf`) matched against `X-CSRF-Token` header on state-changing requests (`csrfMiddleware.js`).
3. **NoSQL Injection & Prototype Pollution**: Recursive request sanitization (`nosqlSanitize.js`) stripping `$`-prefixed MongoDB operators and `__proto__`/`constructor`/`prototype` keys.
4. **SSRF & DNS Rebinding Prevention**: `ssrfGuard.js` blocks non-HTTP(S) schemes, embedded credentials, non-standard ports, private/loopback/link-local/cloud-metadata IPv4/IPv6 ranges, resolves DNS before connecting, and validates every redirect hop up to max 4 hops with response size & timeout caps.
5. **Authentication & Session Security**: `bcryptjs` (cost 12) password hashing, short-lived JWT access tokens (`15m`) + rotating refresh tokens in HttpOnly cookies, account lockout after repeated failures, server-generated SVG + accessible math CAPTCHAs, cryptographically secure 6-digit OTPs with expiration & attempt limits.
6. **IDOR & Broken Access Control**: Server-side ownership checks on every `/scans/:id`, `/reports/:id/export`, `/watchlist/:id`, and `/notifications/:id` endpoint; server-side RBAC (`requireRole('admin', 'moderator')`).
7. **Quarantined File Uploads**: Uploaded files are saved outside public directories in `backend/uploads/quarantine/`, checked via magic-byte headers, never executed, and deleted in `finally` blocks immediately after inspection.
8. **Privacy-Preserving Password Check**: Uses k-anonymity 5-char SHA-1 prefix lookup (`api.pwnedpasswords.com/range/`) so raw passwords are never stored, logged, or transmitted.
9. **Prompt Injection Defense**: AI Assistant strips control characters, blocks system-override patterns, and isolates scan context as untrusted data.
