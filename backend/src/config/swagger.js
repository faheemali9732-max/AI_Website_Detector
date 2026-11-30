const swaggerSpec = {
  openapi: '3.0.3',
  info: {
    title: 'AI Website Detector — REST API',
    version: '1.0.0',
    description: 'Detect. Verify. Protect. Enterprise-grade AI Cybersecurity, Fraud Detection and Digital Verification Platform API.',
  },
  servers: [{ url: '/api/v1', description: 'API v1' }],
  components: {
    securitySchemes: {
      cookieAuth: { type: 'apiKey', in: 'cookie', name: 'awd_access' },
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
  },
  paths: {
    '/health': { get: { summary: 'Backend & service health status', responses: { 200: { description: 'Healthy' } } } },
    '/ready': { get: { summary: 'Database readiness probe', responses: { 200: { description: 'Ready' }, 503: { description: 'DB unavailable' } } } },
    '/auth/captcha': { get: { summary: 'Generate server SVG CAPTCHA + accessible prompt', responses: { 200: { description: 'Challenge issued' } } } },
    '/auth/register': { post: { summary: 'Register account (pending OTP verification)', responses: { 201: { description: 'OTP issued' }, 409: { description: 'Account exists' } } } },
    '/auth/verify-otp': { post: { summary: 'Verify registration OTP and activate account', responses: { 200: { description: 'Verified' } } } },
    '/auth/login': { post: { summary: 'Authenticate user and issue HttpOnly JWT cookies', responses: { 200: { description: 'Authenticated' }, 401: { description: 'Invalid credentials' } } } },
    '/auth/refresh': { post: { summary: 'Rotate refresh token and issue new access cookie', responses: { 200: { description: 'Refreshed' } } } },
    '/auth/logout': { post: { summary: 'Revoke session and clear cookies', responses: { 200: { description: 'Logged out' } } } },
    '/auth/forgot-password': { post: { summary: 'Request password recovery OTP', responses: { 200: { description: 'Generic recovery response' } } } },
    '/auth/reset-password': { post: { summary: 'Reset password and revoke all sessions', responses: { 200: { description: 'Password reset' } } } },
    '/scans/universal': { post: { summary: 'Auto-detect input type and execute appropriate AI scanner', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Scan result' } } } },
    '/scans/website': { post: { summary: 'AI website phishing/SSL/RDAP/header/ML analysis', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Website scan result' } } } },
    '/scans/link': { post: { summary: 'Spam/phishing link & redirect chain analysis', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Link scan result' } } } },
    '/scans/product': { post: { summary: 'Product authenticity & counterfeit risk check (supports multipart proof photos, OCR, QR, barcode, URL optional)', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Product verification result' } } } },
    '/scans/barcode': { post: { summary: 'Barcode GS1 validation (UPC-A/E, EAN-8/13, GTIN-14, Code 128/39, ITF, Data Matrix) & real product lookup', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Barcode scan result' } } } },
    '/scans/lookup-product': { post: { summary: 'Fast live lookup for decoded barcode/QR/GS1 Digital Link product, manufacturer, and reference pricing data', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Lookup metadata' } } } },
    '/scans/qr': { post: { summary: 'QR code destination, official brand domain, scam report & unique token clone check', security: [{ cookieAuth: [] }], responses: { 200: { description: 'QR scan result' } } } },
    '/scans/brand': { post: { summary: 'Website brand impersonation & physical brand/manufacturer evidence check', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Brand verification result' } } } },
    '/scans/screenshot': { post: { summary: 'Upload-first screenshot & OCR phishing/scam analysis (URL optional)', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Screenshot scan result' } } } },
    '/scans/price': { post: { summary: 'Price intelligence, fake discount & OCR price-tag analysis', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Price analysis result' } } } },
    '/scans/history': { get: { summary: 'Paginated user scan history', security: [{ cookieAuth: [] }], responses: { 200: { description: 'History list' } } } },
    '/dashboard/stats': { get: { summary: 'Real MongoDB statistics for user dashboard', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Dashboard metrics' } } } },
    '/admin/analytics': { get: { summary: 'Admin platform analytics (RBAC protected)', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Analytics' }, 403: { description: 'Forbidden' } } } },
  },
};

module.exports = swaggerSpec;
