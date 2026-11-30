const pino = require('pino');
const config = require('./env');

const logger = pino({
  level: config.isTest ? 'silent' : process.env.LOG_LEVEL || 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      '*.password',
      '*.passwordHash',
      '*.confirmPassword',
      '*.otp',
      '*.otpHash',
      '*.token',
      '*.refreshToken',
      '*.accessToken',
      '*.cvv',
      '*.cardNumber',
    ],
    censor: '[REDACTED]',
  },
  transport:
    !config.isProd && !config.isTest
      ? {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:standard',
            ignore: 'pid,hostname',
          },
        }
      : undefined,
});

module.exports = logger;
