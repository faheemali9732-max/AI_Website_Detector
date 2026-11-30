const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const createApp = require('../src/app');
const { CaptchaChallenge, OTPVerification, User } = require('../src/models');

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

async function getValidCaptchaAnswer(challengeId) {
  // Retrieve accessible prompt or test directly by creating known answer
  const doc = await CaptchaChallenge.findOne({ challengeId }).select('+accessibleAnswerHash');
  const { sha256 } = require('../src/security/cryptoUtils');
  for (let ans = 12; ans <= 60; ans += 1) {
    if (sha256(`${challengeId}:${ans}`) === doc.accessibleAnswerHash) {
      return String(ans);
    }
  }
  throw new Error('Could not solve test accessible prompt');
}

describe('Phase 2 Authentication & Security Flows', () => {
  it('completes full registration -> CAPTCHA -> OTP -> login -> refresh -> me -> logout', async () => {
    const captchaRes = await request(app).get('/api/v1/auth/captcha').expect(200);
    const { challengeId } = captchaRes.body.data;
    const answer = await getValidCaptchaAnswer(challengeId);

    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Ayesha',
        lastName: 'Khan',
        authMethod: 'email',
        identifier: 'ayesha@example.com',
        password: 'StrongPass@2026!',
        confirmPassword: 'StrongPass@2026!',
        captchaId: challengeId,
        captchaAnswer: answer,
        acceptTerms: true,
      })
      .expect(201);

    expect(regRes.body.data.requiresOtpVerification).toBe(true);
    const devOtp = regRes.body.data.devOtpPreview;
    expect(devOtp).toMatch(/^\d{6}$/);

    // Verify CAPTCHA reuse is blocked
    await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Bob',
        lastName: 'Ali',
        authMethod: 'email',
        identifier: 'bob@example.com',
        password: 'StrongPass@2026!',
        confirmPassword: 'StrongPass@2026!',
        captchaId: challengeId,
        captchaAnswer: answer,
        acceptTerms: true,
      })
      .expect(400);

    // Reject incorrect OTP
    const badOtpRes = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ identifier: 'ayesha@example.com', authMethod: 'email', otp: '000000' })
      .expect(400);
    expect(badOtpRes.body.error.message).toBe('Incorrect OTP.');

    // Verify correct OTP
    await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ identifier: 'ayesha@example.com', authMethod: 'email', otp: devOtp })
      .expect(200);

    // Prevent duplicate verified account
    const cap2 = await request(app).get('/api/v1/auth/captcha').expect(200);
    const ans2 = await getValidCaptchaAnswer(cap2.body.data.challengeId);
    const dupRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Ayesha',
        lastName: 'Khan',
        authMethod: 'email',
        identifier: 'AYESHA@example.com',
        password: 'StrongPass@2026!',
        confirmPassword: 'StrongPass@2026!',
        captchaId: cap2.body.data.challengeId,
        captchaAnswer: ans2,
        acceptTerms: true,
      })
      .expect(409);
    expect(dupRes.body.error.message).toBe('Account already exists.');

    // Login with wrong password
    await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'ayesha@example.com', password: 'WrongPassword1!' })
      .expect(401);

    // Login with valid credentials
    const agent = request.agent(app);
    const loginRes = await agent
      .post('/api/v1/auth/login')
      .send({ identifier: 'ayesha@example.com', password: 'StrongPass@2026!', rememberMe: true })
      .expect(200);

    expect(loginRes.body.data.user.email).toBe('ayesha@example.com');
    expect(loginRes.body.data.user.passwordHash).toBeUndefined();
    const csrfToken = loginRes.body.data.csrfToken;
    expect(csrfToken).toBeTruthy();

    // Protected /auth/me works
    const meRes = await agent.get('/api/v1/auth/me').expect(200);
    expect(meRes.body.data.user.firstName).toBe('Ayesha');

    // Refresh session (rotates refresh token and CSRF token)
    const refreshRes = await agent.post('/api/v1/auth/refresh').expect(200);
    const refreshedCsrf = refreshRes.body.data.csrfToken;

    // Logout requires CSRF header when cookie present
    await agent.post('/api/v1/auth/logout').expect(403);
    await agent.post('/api/v1/auth/logout').set('X-CSRF-Token', refreshedCsrf).expect(200);

    // Protected route rejects after logout
    await agent.get('/api/v1/auth/me').expect(401);
  });

  it('handles expired OTP and password recovery flow', async () => {
    const cap = await request(app).get('/api/v1/auth/captcha').expect(200);
    const ans = await getValidCaptchaAnswer(cap.body.data.challengeId);

    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Bilal',
        lastName: 'Ahmed',
        authMethod: 'email',
        identifier: 'bilal@example.com',
        password: 'StrongPass@2026!',
        confirmPassword: 'StrongPass@2026!',
        captchaId: cap.body.data.challengeId,
        captchaAnswer: ans,
        acceptTerms: true,
      })
      .expect(201);

    // Force expire OTP
    await OTPVerification.updateMany({ identifier: 'bilal@example.com' }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

    const expRes = await request(app)
      .post('/api/v1/auth/verify-otp')
      .send({ identifier: 'bilal@example.com', otp: reg.body.data.devOtpPreview })
      .expect(400);
    expect(expRes.body.error.message).toBe('OTP has expired.');

    // Activate user for recovery test
    await User.updateOne({ email: 'bilal@example.com' }, { $set: { isVerified: true, status: 'active' } });

    const forgotRes = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ identifier: 'bilal@example.com' })
      .expect(200);
    const recOtp = forgotRes.body.data.devOtpPreview;

    const verifyRec = await request(app)
      .post('/api/v1/auth/verify-recovery-otp')
      .send({ identifier: 'bilal@example.com', otp: recOtp })
      .expect(200);

    await request(app)
      .post('/api/v1/auth/reset-password')
      .send({
        identifier: 'bilal@example.com',
        resetToken: verifyRec.body.data.resetToken,
        newPassword: 'NewStrongPass@2026!',
        confirmPassword: 'NewStrongPass@2026!',
      })
      .expect(200);

    await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'bilal@example.com', password: 'NewStrongPass@2026!' })
      .expect(200);
  });
});
