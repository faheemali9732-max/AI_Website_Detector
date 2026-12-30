import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import swaggerUi from 'swagger-ui-express';

import config from './config/env.js';
import swaggerSpec from './config/swagger.js';
import { requestTracker } from './middleware/requestId.js';
import { globalLimiter } from './middleware/rateLimiters.js';
import { nosqlSanitize } from './security/nosqlSanitize.js';
import { csrfProtection } from './security/csrfMiddleware.js';
import { notFoundHandler, errorHandler } from './middleware/errorHandler.js';
import { apiV1Routes } from './routes/index.js';
import { parseConfiguredOrigins, corsOriginCallback } from './utils/corsOrigins.js';

function configureApp(app, { beforeRoutes } = {}) {
  app.set('trust proxy', 1);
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

export { createApp, configureApp };