const express = require('express');
const { configureApp } = require('../src/app');
const { connectDatabase } = require('../src/config/db');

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
module.exports = app;
