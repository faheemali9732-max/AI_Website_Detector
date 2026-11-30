const jwt = require('jsonwebtoken');
const config = require('../config/env');
const { User, Session } = require('../models');
const AppError = require('../utils/AppError');

function extractAccessToken(req) {
  if (req.cookies?.awd_access) {
    return req.cookies.awd_access;
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return null;
}

async function requireAuth(req, _res, next) {
  try {
    const token = extractAccessToken(req);
    if (!token) {
      return next(new AppError('Authentication required. Please log in.', 401, 'UNAUTHORIZED'));
    }

    const decoded = jwt.verify(token, config.jwt.accessSecret);
    const user = await User.findById(decoded.sub);
    if (!user || user.status === 'deleted') {
      return next(new AppError('User account no longer exists.', 401, 'UNAUTHORIZED'));
    }
    if (user.status === 'suspended') {
      return next(new AppError('Your account has been suspended. Contact support.', 403, 'ACCOUNT_SUSPENDED'));
    }
    if (!user.isVerified || user.status !== 'active') {
      return next(new AppError('Account verification required before accessing this resource.', 403, 'ACCOUNT_UNVERIFIED'));
    }

    if (decoded.sid) {
      const session = await Session.findOne({
        _id: decoded.sid,
        userId: user._id,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      });
      if (!session) {
        return next(new AppError('Session has been revoked or expired. Please log in again.', 401, 'SESSION_REVOKED'));
      }
      req.sessionId = session._id.toString();
    }

    req.user = {
      id: user._id.toString(),
      _id: user._id,
      role: user.role,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      firstName: user.firstName,
      lastName: user.lastName,
      twoFactorEnabled: user.twoFactorEnabled,
    };
    return next();
  } catch (err) {
    return next(err);
  }
}

async function optionalAuth(req, _res, next) {
  try {
    const token = extractAccessToken(req);
    if (!token) return next();
    const decoded = jwt.verify(token, config.jwt.accessSecret);
    const user = await User.findById(decoded.sub);
    if (user && user.status === 'active' && user.isVerified) {
      req.user = {
        id: user._id.toString(),
        _id: user._id,
        role: user.role,
        email: user.email,
        phone: user.phone,
        fullName: user.fullName,
      };
      req.sessionId = decoded.sid || null;
    }
    return next();
  } catch {
    return next();
  }
}

function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError('Insufficient permissions to access this resource.', 403, 'FORBIDDEN'));
    }
    return next();
  };
}

module.exports = {
  extractAccessToken,
  requireAuth,
  optionalAuth,
  requireRole,
};
