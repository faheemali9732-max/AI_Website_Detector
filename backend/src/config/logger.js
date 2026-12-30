import { createRequire } from 'module';
import pino from 'pino';
import config from './env.js';

function buildDevTransport() {
  if (config.isProd || config.isTest || config.isVercel || process.env.PINO_PRETTY === 'false') {
    return undefined;
  }
  try {
    const require = createRequire(import.meta.url);
    const resolvedTarget = require.resolve('pino-pretty');
    return {
      target: resolvedTarget,
      options: {
        colorize: true,
        translateTime: 'SYS:standard',
        ignore: 'pid,hostname',
      },
    };
  } catch {
    return undefined;
  }
}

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
  transport: buildDevTransport(),
});

Object.defineProperty(logger, 'buildDevTransport', { value: buildDevTransport, enumerable: false });
export default logger;