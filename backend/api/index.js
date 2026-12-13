const createApp = require('../src/app');
const { connectDatabase } = require('../src/config/db');

const app = createApp();

/**
 * Vercel Serverless Express entrypoint: ensures a warm cached MongoDB Atlas
 * connection before delegating HTTP traffic to the Express application.
 */
module.exports = async function handler(req, res) {
  await connectDatabase();
  return app(req, res);
};
