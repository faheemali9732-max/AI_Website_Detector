const express = require('express');
const adminController = require('../controllers/adminController');
const { requireAuth, requireRole } = require('../middleware/authMiddleware');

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
router.get('/catalog', requireRole('admin'), adminController.listCatalogProducts);
router.post('/catalog', requireRole('admin'), adminController.upsertCatalogProduct);
router.post('/catalog/import', requireRole('admin'), adminController.importCatalogProducts);
router.patch('/catalog/:id', requireRole('admin'), adminController.updateCatalogProduct);
router.delete('/catalog/:id', requireRole('admin'), adminController.deleteCatalogProduct);

module.exports = router;
