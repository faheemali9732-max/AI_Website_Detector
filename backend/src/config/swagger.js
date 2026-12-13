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
    '/scans/qr': { post: { summary: 'QR code destination, official brand domain, scam report & unique token clone check', security: [{ cookieAuth: [] }], responses: { 200: { description: 'QR scan result' } } } },
    '/scans/brand': { post: { summary: 'Website brand impersonation & physical brand evidence check', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Brand verification result' } } } },
    '/scans/screenshot': { post: { summary: 'Upload-first screenshot, OCR, and visual clone similarity analysis', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Screenshot scan result' } } } },
    '/scans/visual-clone': { post: { summary: 'Dedicated CV website visual layout, logo, palette & perceptual clone comparison', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Visual clone similarity result' } } } },
    '/scans/history-intel': { post: { summary: 'Website historical timeline via MongoDB scan history, RDAP, crt.sh, and Wayback CDX', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Historical timeline' } } } },
    '/scans/geolocation': { post: { summary: 'Website server IP & geo-location intelligence (SSRF-protected, non-GPS hosting metadata)', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Server IP geo-location intelligence' } } } },
    '/monitoring': { get: { summary: 'List consent-based scheduled website monitors', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Monitored sites' } } } },
    '/scans/history': { get: { summary: 'Paginated user scan history', security: [{ cookieAuth: [] }], responses: { 200: { description: 'History list' } } } },
    '/dashboard/stats': { get: { summary: 'Real MongoDB statistics for user dashboard', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Dashboard metrics' } } } },
    '/admin/analytics': { get: { summary: 'Admin platform analytics (RBAC protected)', security: [{ cookieAuth: [] }], responses: { 200: { description: 'Analytics' }, 403: { description: 'Forbidden' } } } },
  },
};

module.exports = swaggerSpec;
