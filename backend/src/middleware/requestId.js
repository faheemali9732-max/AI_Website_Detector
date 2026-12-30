const crypto = require('crypto');
const logger = require('../config/logger');

function requestTracker(req, res, next) {
  const requestId = req.headers['x-request-id'] || crypto.randomUUID();
  res.locals.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);

  const startedAt = Date.now();
  res.on('finish', () => {
    const durationMs = Date.now() - startedAt;
    logger.info(
      {
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs,
        userId: req.user?.id || null,
      },
      'HTTP request completed'
    );
  });
  next();
}

module.exports = { requestTracker };
