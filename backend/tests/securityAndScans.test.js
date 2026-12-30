const request = require('supertest');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { createApp } = require('../src/app');
const { User, UserSettings } = require('../src/models');

let mongod;
let app;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  app = createApp();
});

afterAll(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});

beforeEach(async () => {
  const collections = await mongoose.connection.db.collections();
  for (const col of collections) {
    await col.deleteMany({});
  }
});

async function createAndLoginUser(email, role = 'user') {
  const user = await User.create({
    firstName: 'Test',
    lastName: 'User',
    authMethod: 'email',
    email,
    passwordHash: await bcrypt.hash('StrongPass@2026!', 8),
    role,
    status: 'active',
    isVerified: true,
    acceptedTermsAt: new Date(),
  });
  await UserSettings.create({ userId: user._id });

  const agent = request.agent(app);
  const loginRes = await agent.post('/api/v1/auth/login').send({ identifier: email, password: 'StrongPass@2026!' }).expect(200);
  return { agent, user, csrfToken: loginRes.body.data.csrfToken };
}

describe('Scanners, RBAC, IDOR, SSRF & NoSQL Injection Security', () => {
  it('blocks SSRF internal IP, localhost, and cloud metadata endpoints', async () => {
    const { agent, csrfToken } = await createAndLoginUser('user1@example.com');

    for (const maliciousUrl of ['http://127.0.0.1:5000', 'http://169.254.169.254/latest/meta-data/', 'http://localhost:8000', 'http://10.0.0.1']) {
      const res = await agent
        .post('/api/v1/scans/website')
        .set('X-CSRF-Token', csrfToken)
        .send({ url: maliciousUrl });
      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    }
  });

  it('prevents NoSQL injection on login and prevents admin privilege escalation', async () => {
    const { agent } = await createAndLoginUser('regular@example.com', 'user');

    // Attempt NoSQL operator injection in login
    const injRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: { $ne: '' }, password: { $ne: '' } });
    expect(injRes.status).toBe(400);

    // Regular user cannot access admin endpoints
    await agent.get('/api/v1/admin/analytics').expect(403);
    await agent.get('/api/v1/admin/users').expect(403);

    // Admin can access admin endpoints
    const { agent: adminAgent, csrfToken: adminCsrf } = await createAndLoginUser('admin@example.com', 'admin');
    const adminRes = await adminAgent.get('/api/v1/admin/analytics').expect(200);
    expect(adminRes.body.data.totalUsers).toBe(2);

    // Regular user cannot read another user's private scan report (IDOR protection)
    const scanRes = await adminAgent
      .post('/api/v1/scans/message')
      .set('X-CSRF-Token', adminCsrf)
      .send({ messageText: 'Congratulations! You won a lottery prize. Share OTP now.' })
      .expect(200);
    const adminScanId = scanRes.body.data.scan._id;

    await agent.get(`/api/v1/scans/${adminScanId}`).expect(403);
    await agent.get(`/api/v1/scans/${adminScanId}/export?format=json`).expect(403);
  });

  it('runs consolidated website (+ store audit), email, bilingual message, and export contracts, and confirms removed endpoints return 404', async () => {
    const { agent, csrfToken } = await createAndLoginUser('scanner@example.com');

    const siteRes = await agent
      .post('/api/v1/scans/website')
      .set('X-CSRF-Token', csrfToken)
      .send({ url: 'http://paypa1-verify-account.tk/login' })
      .expect(200);
    expect(siteRes.body.data.scan.riskScore).toBeGreaterThanOrEqual(46);
    expect(siteRes.body.data.result.riskFactors.some((f) => f.code === 'BRAND_IMPERSONATION')).toBe(true);
    expect(siteRes.body.data.result.rawDetails.websiteProfile).toBeTruthy();
    expect(siteRes.body.data.result.rawDetails.verdictSummary.verdict).toBeTruthy();

    // Fake-store indicators merged into Website Detector
    const shopSiteRes = await agent
      .post('/api/v1/scans/website')
      .set('X-CSRF-Token', csrfToken)
      .send({
        url: 'http://flash-deals-outlet.tk',
        storeName: 'Discount Outlets',
        discountClaimPercent: 85,
        paymentMethodsText: 'crypto only',
      })
      .expect(200);
    expect(shopSiteRes.body.data.result.riskFactors.some((f) => f.code === 'UNPROTECTED_PAYMENT_ONLY')).toBe(true);

    // Bilingual Roman Urdu & Urdu script alignment + chat manipulation merge into /scans/message
    const romanUrduRes = await agent
      .post('/api/v1/scans/message')
      .set('X-CSRF-Token', csrfToken)
      .send({ messageText: 'Aap ka JazzCash account band ho jayega. Apna OTP share karen warna account block ho jayega' })
      .expect(200);
    const urduScriptRes = await agent
      .post('/api/v1/scans/message')
      .set('X-CSRF-Token', csrfToken)
      .send({ messageText: 'آپ کا جاز کیش اکاؤنٹ بند ہو جائے گا۔ اپنا او ٹی پی شیئر کریں ورنہ اکاؤنٹ بلاک ہو جائے گا' })
      .expect(200);
    expect(romanUrduRes.body.data.scan.riskScore).toBeGreaterThanOrEqual(71);
    expect(urduScriptRes.body.data.scan.riskScore).toBeGreaterThanOrEqual(71);

    // Verify all removed standalone & unrelated endpoints return HTTP 404
    for (const removedPath of [
      '/api/v1/scans/shopping',
      '/api/v1/scans/reviews',
      '/api/v1/scans/phone',
      '/api/v1/scans/breach',
      '/api/v1/scans/file',
      '/api/v1/scans/document',
      '/api/v1/scans/social',
      '/api/v1/scans/job',
      '/api/v1/scans/investment',
      '/api/v1/scans/conversation',
      '/api/v1/scans/visual-clone',
      '/api/v1/scans/product',
      '/api/v1/scans/barcode',
      '/api/v1/scans/lookup-product',
      '/api/v1/scans/price',
      '/api/v1/scans/fakenews',
      '/api/v1/scans/image',
      '/api/v1/scans/deepfake',
      '/api/v1/scans/password-check',
    ]) {
      const deadRes = await agent.post(removedPath).set('X-CSRF-Token', csrfToken).send({});
      expect(deadRes.status).toBe(404);
    }

    // CSV export works
    const csvRes = await agent.get(`/api/v1/scans/${siteRes.body.data.scan._id}/export?format=csv`).expect(200);
    expect(csvRes.text).toContain('AI Website Detector');

    // Dashboard stats reflect real DB counts without product/price counters
    const statsRes = await agent.get('/api/v1/dashboard/stats').expect(200);
    expect(statsRes.body.data.totals.totalScans).toBe(4);
    expect(statsRes.body.data.totals.moderateRiskScans).toBeDefined();
    expect(statsRes.body.data.totals.productChecks).toBeUndefined();
  });

  it('supports backward-compatible deployment environment aliases (MONGODB_URI, AI_ENGINE_URL, GOOGLE_SAFE_BROWSING_KEY, URLHAUS_AUTH_KEY)', async () => {
    const prev = {
      MONGO_URI: process.env.MONGO_URI,
      MONGODB_URI: process.env.MONGODB_URI,
      AI_SERVICE_URL: process.env.AI_SERVICE_URL,
      AI_ENGINE_URL: process.env.AI_ENGINE_URL,
      GOOGLE_SAFE_BROWSING_API_KEY: process.env.GOOGLE_SAFE_BROWSING_API_KEY,
      GOOGLE_SAFE_BROWSING_KEY: process.env.GOOGLE_SAFE_BROWSING_KEY,
      URLHAUS_API_KEY: process.env.URLHAUS_API_KEY,
      URLHAUS_AUTH_KEY: process.env.URLHAUS_AUTH_KEY,
    };
    try {
      delete process.env.MONGO_URI;
      delete process.env.AI_SERVICE_URL;
      delete process.env.GOOGLE_SAFE_BROWSING_API_KEY;
      delete process.env.URLHAUS_API_KEY;
      process.env.MONGODB_URI = 'mongodb://alias-db.local:27017/awd';
      process.env.AI_ENGINE_URL = 'https://alias-engine.example.com';
      process.env.GOOGLE_SAFE_BROWSING_KEY = 'gsb_alias_test_key';
      process.env.URLHAUS_AUTH_KEY = 'urlhaus_alias_test_key';

      const dotenv = require('dotenv');
      const origCfg = dotenv.config;
      dotenv.config = () => ({ parsed: {} });
      const envPath = require.resolve('../src/config/env');
      delete require.cache[envPath];
      try {
        const cfg = require('../src/config/env');
        expect(cfg.mongoUri).toBe('mongodb://alias-db.local:27017/awd');
        expect(cfg.aiServiceUrl).toBe('https://alias-engine.example.com');
        expect(cfg.providers.googleSafeBrowsingApiKey).toBe('gsb_alias_test_key');
        expect(cfg.providers.urlhausApiKey).toBe('urlhaus_alias_test_key');

        // Render Blueprint fromService hostport (no scheme) resolves cleanly
        delete require.cache[envPath];
        process.env.AI_SERVICE_URL = 'ai-website-detector-engine:10000';
        const renderCfg = require('../src/config/env');
        expect(renderCfg.aiServiceUrl).toBe('http://ai-website-detector-engine:10000');
      } finally {
        dotenv.config = origCfg;
        delete require.cache[envPath];
      }
    } finally {
      Object.entries(prev).forEach(([k, v]) => {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      });
    }
  });
});
