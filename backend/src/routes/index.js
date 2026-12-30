import express from 'express';
import { router as authRoutes } from './authRoutes.js';
import { router as scanRoutes } from './scanRoutes.js';
import { router as platformRoutes } from './platformRoutes.js';
import { router as adminRoutes } from './adminRoutes.js';
import * as scanController from '../controllers/scanController.js';
import * as platformController from '../controllers/platformController.js';
import { requireAuth } from '../middleware/authMiddleware.js';
import { getDatabaseStatus } from '../config/db.js';
import { getAiEngineHealth } from '../services/aiEngineClient.js';
import { sendSuccess, sendError } from '../utils/apiResponse.js';

const router = express.Router();

router.get('/health', async (_req, res) => {
  const db = getDatabaseStatus();
  const ai = await getAiEngineHealth();
  return sendSuccess(res, {
    message: 'AI Website Detector API is running.',
    data: {
      service: 'AI Website Detector Backend',
      status: 'ok',
      uptimeSeconds: Math.round(process.uptime()),
      database: { connected: db.connected, mode: db.mode },
      aiEngine: { available: ai.available, status: ai.status },
    },
  });
});

router.get('/ready', (_req, res) => {
  const db = getDatabaseStatus();
  if (!db.connected) {
    return sendError(res, {
      statusCode: 503,
      code: 'DATABASE_NOT_READY',
      message: 'Database connection is not ready.',
    });
  }
  return sendSuccess(res, { message: 'Service is ready.', data: { ready: true, mode: db.mode } });
});

router.get('/monitoring/cron/run', platformController.runScheduledMonitorsCron);
router.post('/monitoring/cron/run', platformController.runScheduledMonitorsCron);

router.use('/auth', authRoutes);
router.use('/scans', scanRoutes);
router.use('/admin', adminRoutes);
// Alias /reports to scan history & exports
router.get('/reports', requireAuth, scanController.getScanHistory);
router.get('/reports/:id/export', requireAuth, scanController.exportReport);
router.use('/', platformRoutes);

export { router as apiV1Routes };
