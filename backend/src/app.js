const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const swaggerUi = require('swagger-ui-express');

const config = require('./config/env');
const swaggerSpec = require('./config/swagger');
const { requestTracker } = require('./middleware/requestId');
const { globalLimiter } = require('./middleware/rateLimiters');
const { nosqlSanitize } = require('./security/nosqlSanitize');
const { csrfProtection } = require('./security/csrfMiddleware');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { apiV1Routes } = require('./routes');

function configureApp(app, { beforeRoutes } = {}) {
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

  if (typeof beforeRoutes === 'function') {
    app.use('/api', beforeRoutes);
  }

  // Swagger OpenAPI docs
  app.get('/api/v1/docs.json', (_req, res) => res.json(swaggerSpec));
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec));

  app.use('/api/v1', apiV1Routes);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}

function createApp() {
  const app = express();
  return configureApp(app);
}

module.exports = { createApp, configureApp };
