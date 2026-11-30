const crypto = require('crypto');

function sendSuccess(res, { statusCode = 200, message = 'Success', data = null, meta = {} } = {}) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    meta: {
      timestamp: new Date().toISOString(),
      requestId: res.locals.requestId || crypto.randomUUID(),
      ...meta,
    },
  });
}

function sendError(res, { statusCode = 500, code = 'INTERNAL_ERROR', message = 'An error occurred', details = null } = {}) {
  return res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      ...(details ? { details } : {}),
    },
    meta: {
      timestamp: new Date().toISOString(),
      requestId: res.locals.requestId || crypto.randomUUID(),
    },
  });
}

module.exports = {
  sendSuccess,
  sendError,
};
