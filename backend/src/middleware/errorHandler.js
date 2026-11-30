const { ZodError } = require('zod');
const multer = require('multer');
const config = require('../config/env');
const logger = require('../config/logger');
const { sendError } = require('../utils/apiResponse');

function notFoundHandler(req, res) {
  return sendError(res, {
    statusCode: 404,
    code: 'ROUTE_NOT_FOUND',
    message: `Endpoint ${req.method} ${req.originalUrl} was not found.`,
  });
}

function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || 500;
  let code = err.code || 'INTERNAL_ERROR';
  let message = err.message || 'An unexpected internal error occurred.';
  let details = err.details || null;

  if (err instanceof ZodError) {
    const zodIssues = err.issues || err.errors || [];
    statusCode = 400;
    code = 'VALIDATION_ERROR';
    message = zodIssues[0]?.message || 'Validation failed.';
    details = zodIssues.map((e) => ({
      field: e.path.join('.'),
      message: e.message,
    }));
  } else if (err instanceof multer.MulterError) {
    statusCode = 400;
    code = 'FILE_UPLOAD_ERROR';
    message = err.code === 'LIMIT_FILE_SIZE' ? 'Uploaded file exceeds maximum allowed size.' : err.message;
  } else if (err.name === 'ValidationError' && err.errors) {
    statusCode = 400;
    code = 'DATABASE_VALIDATION_ERROR';
    message = 'Invalid data format submitted.';
    details = Object.values(err.errors).map((e) => ({ field: e.path, message: e.message }));
  } else if (err.name === 'CastError') {
    statusCode = 400;
    code = 'INVALID_IDENTIFIER';
    message = `Invalid identifier for ${err.path}.`;
  } else if (err.code === 11000) {
    statusCode = 409;
    code = 'DUPLICATE_RECORD';
    message = 'A record with this identifier already exists.';
  } else if (err.name === 'JsonWebTokenError' || err.name === 'TokenExpiredError') {
    statusCode = 401;
    code = 'INVALID_OR_EXPIRED_TOKEN';
    message = 'Authentication session has expired or is invalid.';
  }

  logger.error(
    {
      requestId: res.locals.requestId,
      statusCode,
      code,
      path: req.originalUrl,
      method: req.method,
      err: config.isProd ? { message: err.message, code } : err,
    },
    'Request error handled'
  );

  if (config.isProd && statusCode >= 500) {
    message = 'An internal server error occurred. Please try again later.';
    details = null;
  }

  return sendError(res, { statusCode, code, message, details });
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
