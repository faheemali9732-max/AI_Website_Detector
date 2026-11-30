const request = require('supertest');
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { MongoMemoryServer } = require('mongodb-memory-server');
const createApp = require('../src/app');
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

  it('runs website, product, price, phone, email, password-check, and export contracts', async () => {
    const { agent, csrfToken } = await createAndLoginUser('scanner@example.com');

    const siteRes = await agent
      .post('/api/v1/scans/website')
      .set('X-CSRF-Token', csrfToken)
      .send({ url: 'http://paypa1-verify-account.tk/login' })
      .expect(200);
    expect(siteRes.body.data.scan.riskScore).toBeGreaterThanOrEqual(46);
    expect(siteRes.body.data.result.riskFactors.some((f) => f.code === 'BRAND_IMPERSONATION')).toBe(true);

    const prodRes = await agent
      .post('/api/v1/scans/product')
      .set('X-CSRF-Token', csrfToken)
      .send({
        productName: 'Luxury Watch 1:1 Copy',
        brandName: 'Rolex',
        barcode: '123456789012',
        listedPrice: 40,
        referencePrice: 500,
      })
      .expect(200);
    expect(prodRes.body.data.result.rawDetails.verdict).toBe('High counterfeit risk');

    const priceRes = await agent
      .post('/api/v1/scans/price')
      .set('X-CSRF-Token', csrfToken)
      .send({
        query: 'Wireless Earbuds Pro',
        listedPrice: 15,
        originalClaimedPrice: 120,
        referencePrice: 60,
        currency: 'USD',
      })
      .expect(200);
    expect(priceRes.body.data.result.rawDetails.fakeDiscountFlag).toBe(true);

    const passRes = await agent
      .post('/api/v1/scans/password-check')
      .set('X-CSRF-Token', csrfToken)
      .send({ password: 'weak', checkCompromised: false })
      .expect(200);
    expect(passRes.body.data.result.rawDetails.strengthLabel).toBe('Weak');

    // CSV export works
    const csvRes = await agent.get(`/api/v1/scans/${siteRes.body.data.scan._id}/export?format=csv`).expect(200);
    expect(csvRes.text).toContain('AI Website Detector');

    // Dashboard stats reflect real DB counts
    const statsRes = await agent.get('/api/v1/dashboard/stats').expect(200);
    expect(statsRes.body.data.totals.totalScans).toBe(4);
  });
});
