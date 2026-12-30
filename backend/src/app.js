const { resolveExport } = require('./utils/cjsInterop');
const express = resolveExport(require('express'));
const helmet = resolveExport(require('helmet'));
const cors = resolveExport(require('cors'));
const cookieParser = resolveExport(require('cookie-parser'));
const swaggerUi = resolveExport(require('swagger-ui-express'));

const config = resolveExport(require('./config/env'));
const swaggerSpec = resolveExport(require('./config/swagger'));
const requestTracker = resolveExport(require('./middleware/requestId'), 'requestTracker');
const { globalLimiter } = resolveExport(require('./middleware/rateLimiters'));
const { nosqlSanitize } = resolveExport(require('./security/nosqlSanitize'));
const { csrfProtection } = resolveExport(require('./security/csrfMiddleware'));
const { notFoundHandler, errorHandler } = resolveExport(require('./middleware/errorHandler'));
const apiV1Routes = resolveExport(require('./routes'));

function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  const { parseConfiguredOrigins, corsOriginCallback } = require('./utils/corsOrigins');
  const allowedOrigins = parseConfiguredOrigins();

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'", "'unsafe-inline'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
          connectSrc: ["'self'", ...allowedOrigins, config.aiServiceUrl],
        },
      },
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin: corsOriginCallback,
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Request-Id'],
    })
  );

  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));
  app.use(cookieParser());
  app.use(nosqlSanitize);
  app.use(requestTracker);
  app.use('/api', globalLimiter);
  app.use(csrfProtection);

  // Swagger OpenAPI docs
  app.get('/api/v1/docs.json', (_req, res) => res.json(swaggerSpec));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

  app.use('/api/v1', apiV1Routes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

Object.defineProperty(createApp, 'createApp', { value: createApp, enumerable: false });
Object.defineProperty(createApp, 'default', { value: createApp, enumerable: false });
module.exports = createApp;
