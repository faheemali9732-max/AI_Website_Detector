const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const logger = require('../config/logger');

let io = null;

function parseCookieHeader(cookieHeader = '') {
  const cookies = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      cookies[k] = v;
    }
  }
  return cookies;
}

function initSocketServer(httpServer) {
  const { corsOriginCallback } = require('../utils/corsOrigins');
  io = new Server(httpServer, {
    cors: {
      origin: corsOriginCallback,
      credentials: true,
    },
  });

  io.use((socket, next) => {
    try {
      const cookies = parseCookieHeader(socket.handshake.headers.cookie || '');
      const token = cookies.awd_access || socket.handshake.auth?.token;
      if (!token) {
        return next(new Error('Authentication required for real-time notifications.'));
      }
      const decoded = jwt.verify(token, config.jwt.accessSecret);
      socket.userId = decoded.sub;
      socket.userRole = decoded.role;
      return next();
    } catch {
      return next(new Error('Invalid or expired socket session.'));
    }
  });

  io.on('connection', (socket) => {
    const room = `user:${socket.userId}`;
    socket.join(room);
    if (socket.userRole === 'admin') {
      socket.join('role:admin');
    }
    logger.debug({ userId: socket.userId }, 'Socket.IO client connected');

    socket.on('disconnect', () => {
      logger.debug({ userId: socket.userId }, 'Socket.IO client disconnected');
    });
  });

  return io;
}

function emitToUser(userId, event, payload) {
  if (!io || !userId) return;
  io.to(`user:${userId.toString()}`).emit(event, payload);
}

function broadcastAnnouncement(payload) {
  if (!io) return;
  io.emit('notification:announcement', payload);
}

module.exports = {
  initSocketServer,
  emitToUser,
  broadcastAnnouncement,
};
