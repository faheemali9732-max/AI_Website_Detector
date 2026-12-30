const { resolveExport } = require('../src/utils/cjsInterop');
const appModule = require('../src/app');
const dbModule = require('../src/config/db');

const connectDatabase = resolveExport(dbModule, 'connectDatabase');
let cachedApp = null;

function getExpressApp() {
  if (!cachedApp) {
    const createApp = resolveExport(appModule, 'createApp');
    if (typeof createApp !== 'function') {
      throw new TypeError(
        `createApp export could not be resolved as a function (type=${typeof appModule}, keys=${Object.keys(appModule || {}).join(',')})`
      );
    }
    cachedApp = createApp();
  }
  return cachedApp;
}

// Pre-initialize Express app synchronously when module loads in warm containers
cachedApp = getExpressApp();

/**
 * Vercel Serverless Express entrypoint: ensures a warm cached MongoDB Atlas
 * connection before delegating HTTP traffic to the Express application.
 */
module.exports = async function handler(req, res) {
  await connectDatabase();
  const app = getExpressApp();
  return app(req, res);
};
