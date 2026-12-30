import express from 'express';
import * as adminController from '../controllers/adminController.js';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';

const router = express.Router();

router.use(requireAuth);
router.use(requireRole('admin', 'moderator'));

router.get('/analytics', adminController.getAdminAnalytics);
router.get('/reports', adminController.listScamReportsForModeration);
router.patch('/reports/:id', adminController.moderateScamReport);
router.get('/feedback', adminController.listFeedback);
router.get('/health', adminController.getSystemHealth);
router.get('/models', adminController.getApiUsageAndModels);

// Admin-only routes
router.get('/users', requireRole('admin'), adminController.listUsers);
router.patch('/users/:id', requireRole('admin'), adminController.updateUserStatusOrRole);
router.post('/announcements', requireRole('admin'), adminController.sendAdminAnnouncement);
router.get('/logs', requireRole('admin'), adminController.getAuditLogs);

export { router };