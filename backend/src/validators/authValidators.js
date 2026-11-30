const { z } = require('zod');
const { evaluatePasswordStrength } = require('../security/cryptoUtils');

const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const phoneDigitsRegex = /^\d{7,15}$/;

const registerSchema = z
  .object({
    firstName: z.string().trim().min(2, 'First name must be at least 2 characters.').max(60),
    middleName: z.string().trim().max(60).optional().default(''),
    lastName: z.string().trim().min(2, 'Last name must be at least 2 characters.').max(60),
    authMethod: z.enum(['email', 'phone']),
    identifier: z.string().trim().min(3, 'Email or phone number is required.').max(160),
    countryCode: z.string().trim().max(6).optional().default('+92'),
    password: z.string().min(8, 'Password must be at least 8 characters.').max(128),
    confirmPassword: z.string().min(1, 'Confirm password is required.'),
    captchaId: z.string().trim().min(1, 'CAPTCHA challenge is required.'),
    captchaAnswer: z.string().trim().min(1, 'Please solve the CAPTCHA challenge.'),
    acceptTerms: z.literal(true, {
      message: 'You must accept the Terms and Conditions.',
    }),
  })
  .superRefine((data, ctx) => {
    if (data.authMethod === 'email' && !emailRegex.test(data.identifier)) {
      ctx.addIssue({ code: 'custom', path: ['identifier'], message: 'Invalid email address.' });
    }
    if (data.authMethod === 'phone') {
      const digits = data.identifier.replace(/[^\d]/g, '');
      if (!phoneDigitsRegex.test(digits)) {
        ctx.addIssue({ code: 'custom', path: ['identifier'], message: 'Invalid phone number.' });
      }
    }
    if (data.password !== data.confirmPassword) {
      ctx.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'Passwords do not match.' });
    }
    const strength = evaluatePasswordStrength(data.password);
    if (!strength.valid) {
      ctx.addIssue({
        code: 'custom',
        path: ['password'],
        message: 'Password must contain at least 8 characters, uppercase, lowercase, number, and symbol.',
      });
    }
  });

const verifyOtpSchema = z.object({
  identifier: z.string().trim().min(3),
  authMethod: z.enum(['email', 'phone']).optional(),
  countryCode: z.string().trim().optional().default('+92'),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit numeric code.'),
});

const resendOtpSchema = z.object({
  identifier: z.string().trim().min(3),
  authMethod: z.enum(['email', 'phone']).optional(),
  countryCode: z.string().trim().optional().default('+92'),
  purpose: z.enum(['registration', 'password_reset']).optional().default('registration'),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(3, 'Email or phone number is required.').max(160),
  password: z.string().min(1, 'Password is required.').max(128),
  rememberMe: z.boolean().optional().default(false),
  countryCode: z.string().trim().optional().default('+92'),
  captchaId: z.string().optional(),
  captchaAnswer: z.string().optional(),
});

const forgotPasswordSchema = z.object({
  identifier: z.string().trim().min(3, 'Registered email or phone number is required.').max(160),
  countryCode: z.string().trim().optional().default('+92'),
});

const verifyRecoverySchema = z.object({
  identifier: z.string().trim().min(3),
  countryCode: z.string().trim().optional().default('+92'),
  otp: z.string().trim().regex(/^\d{6}$/, 'OTP must be a 6-digit numeric code.'),
});

const resetPasswordSchema = z
  .object({
    identifier: z.string().trim().min(3),
    countryCode: z.string().trim().optional().default('+92'),
    resetToken: z.string().trim().min(16, 'Valid recovery token is required.'),
    newPassword: z.string().min(8).max(128),
    confirmPassword: z.string().min(1),
  })
  .superRefine((data, ctx) => {
    if (data.newPassword !== data.confirmPassword) {
      ctx.addIssue({ code: 'custom', path: ['confirmPassword'], message: 'Passwords do not match.' });
    }
    if (!evaluatePasswordStrength(data.newPassword).valid) {
      ctx.addIssue({
        code: 'custom',
        path: ['newPassword'],
        message: 'Password must contain at least 8 characters, uppercase, lowercase, number, and symbol.',
      });
    }
  });

module.exports = {
  registerSchema,
  verifyOtpSchema,
  resendOtpSchema,
  loginSchema,
  forgotPasswordSchema,
  verifyRecoverySchema,
  resetPasswordSchema,
};
