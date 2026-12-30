const request = require('supertest');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { createApp } = require('../src/app');
const { OTPVerification, User } = require('../src/models');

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

describe('Phase 2 Authentication & Security Flows', () => {
  it('completes full registration -> OTP -> login -> refresh -> me -> logout', async () => {
    const regRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Ayesha',
        lastName: 'Khan',
        authMethod: 'email',
        identifier: 'ayesha@example.com',
        password: 'StrongPass@2026!',
        confirmPassword: 'StrongPass@2026!',
        acceptTerms: true,
      })
      .expect(201);

    expect(regRes.body.data.requiresOtpVerification).toBe(true);
    const devOtp = regRes.body.data.devOtpPreview;
    expect(devOtp).toMatch(/^\d{6}$/);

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
    const dupRes = await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Ayesha',
        lastName: 'Khan',
        authMethod: 'email',
        identifier: 'AYESHA@example.com',
        password: 'StrongPass@2026!',
        confirmPassword: 'StrongPass@2026!',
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
    const reg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Bilal',
        lastName: 'Ahmed',
        authMethod: 'email',
        identifier: 'bilal@example.com',
        password: 'StrongPass@2026!',
        confirmPassword: 'StrongPass@2026!',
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

  it('rejects phone number authentication while isolating test SMTP delivery', async () => {
    const phoneReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Phone',
        lastName: 'Blocked',
        authMethod: 'phone',
        identifier: '3001234567',
        password: 'StrongPass@2026!',
        confirmPassword: 'StrongPass@2026!',
        acceptTerms: true,
      });
    expect(phoneReg.status).toBe(400);

    const phoneLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: '+923001234567', password: 'StrongPass@2026!' });
    expect(phoneLogin.status).toBe(400);

    const phoneRecovery = await request(app)
      .post('/api/v1/auth/forgot-password')
      .send({ identifier: '+923001234567' });
    expect(phoneRecovery.status).toBe(400);

    const emailReg = await request(app)
      .post('/api/v1/auth/register')
      .send({
        firstName: 'Test',
        lastName: 'Isolated',
        identifier: 'isolated@example.com',
        password: 'StrongPass@2026!',
        confirmPassword: 'StrongPass@2026!',
        acceptTerms: true,
      })
      .expect(201);
    expect(emailReg.body.data.channel).toBe('email');
    expect(emailReg.body.data.sent).toBe(false);
    expect(emailReg.body.data.deliveryStatus).toBe('provider_unavailable');
    expect(emailReg.body.data.devOtpPreview).toMatch(/^\d{6}$/);
  });

  it('supports HTTPS free-tier email providers (Resend & Brevo) for Render Free compatibility and reports missing configuration honestly', async () => {
    const axios = require('axios');
    const config = require('../src/config/env');
    const { sendEmail } = require('../src/providers/communicationProviders');

    const prevEmail = { ...config.email };
    const prevSmtp = { ...config.smtp };
    const prevProd = config.isProd;
    const origPost = axios.post;

    try {
      // Unconfigured provider reports honest unavailability
      config.email.provider = 'auto';
      config.email.resendApiKey = '';
      config.email.brevoApiKey = '';
      config.smtp.host = '';
      config.smtp.user = '';
      config.smtp.pass = '';
      const unconfigured = await sendEmail({ to: 'user@gmail.com', subject: 'OTP', text: '123456', html: '<b>123456</b>' });
      expect(unconfigured.sent).toBe(false);
      expect(unconfigured.status).toBe('unavailable');

      // Resend HTTPS API (Port 443)
      config.isProd = true;
      config.email.provider = 'auto';
      config.email.from = 'AI Website Detector <verify@example.com>';
      config.email.resendApiKey = 're_test_key_123';
      let capturedCall = null;
      axios.post = async (url, body, opts) => {
        capturedCall = { url, body, opts };
        return { data: { id: 're_msg_001' } };
      };
      const resendRes = await sendEmail({ to: 'user@gmail.com', subject: 'OTP Code', text: 'Code 111222', html: '<p>Code 111222</p>' });
      expect(resendRes.sent).toBe(true);
      expect(resendRes.provider).toBe('resend_https');
      expect(capturedCall.url).toBe('https://api.resend.com/emails');
      expect(capturedCall.opts.headers.Authorization).toBe('Bearer re_test_key_123');

      // Brevo HTTPS API fallback when selected
      config.email.provider = 'brevo';
      config.email.brevoApiKey = 'xkeysib_test_456';
      axios.post = async (url, body, opts) => {
        capturedCall = { url, body, opts };
        return { data: { messageId: '<brevo-123@example.com>' } };
      };
      const brevoRes = await sendEmail({ to: 'user@gmail.com', subject: 'OTP Code', text: 'Code 333444', html: '<p>Code 333444</p>' });
      expect(brevoRes.sent).toBe(true);
      expect(brevoRes.provider).toBe('brevo_https');
      expect(capturedCall.url).toBe('https://api.brevo.com/v3/smtp/email');
      expect(capturedCall.opts.headers['api-key']).toBe('xkeysib_test_456');
    } finally {
      axios.post = origPost;
      Object.assign(config.email, prevEmail);
      Object.assign(config.smtp, prevSmtp);
      config.isProd = prevProd;
    }
  });
});
