const { resolveExport } = require('../utils/cjsInterop');
const express = resolveExport(require('express'));
const authRoutes = resolveExport(require('./authRoutes'));
const scanRoutes = resolveExport(require('./scanRoutes'));
const platformRoutes = resolveExport(require('./platformRoutes'));
const adminRoutes = resolveExport(require('./adminRoutes'));
const scanController = require('../controllers/scanController');
const platformController = require('../controllers/platformController');
const { requireAuth } = require('../middleware/authMiddleware');
const { getDatabaseStatus } = require('../config/db');
const { getAiEngineHealth } = require('../services/aiEngineClient');
const { sendSuccess, sendError } = require('../utils/apiResponse');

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

module.exports = router;
