import express from 'express';
import { configureApp } from '../src/app.js';
import { connectDatabase } from '../src/config/db.js';

const app = express();

configureApp(app, {
  beforeRoutes: async (req, _res, next) => {
    try {
      await connectDatabase();
      return next();
    } catch (err) {
      if (req.path === '/v1/health' || req.path === '/v1/ready') {
        return next();
      }
      return next(err);
    }
  },
});

/**
 * Vercel Services Express entrypoint: directly exports the configured Express
 * application while ensuring warm cached MongoDB Atlas connectivity per request.
 */
export default app;