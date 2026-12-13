const express = require('express');
const platformController = require('../controllers/platformController');
const { requireAuth } = require('../middleware/authMiddleware');
const { createUploadMiddleware } = require('../middleware/uploadMiddleware');

const router = express.Router();
router.use(requireAuth);

const assistantUpload = createUploadMiddleware({ maxSizeMb: 10, allowedTypes: 'evidence', maxFiles: 4 });
function optionalAssistantUpload(req, res, next) {
  if (req.is('multipart/form-data')) {
    return assistantUpload.array('evidenceFiles', 4)(req, res, next);
  }
  return next();
}

// Dashboard
router.get('/dashboard/stats', platformController.getDashboardStats);

// User profile & settings
router.get('/users/profile', platformController.getProfile);
router.patch('/users/profile', platformController.updateProfile);
router.patch('/users/password', platformController.changePassword);
router.get('/users/settings', platformController.getSettings);
router.patch('/users/settings', platformController.updateSettings);
router.get('/users/sessions', platformController.getSessionsAndLogins);
router.delete('/users/sessions/:id', platformController.revokeSession);
router.get('/users/export', platformController.exportPersonalData);
router.delete('/users/account', platformController.deleteAccount);

// Watchlist
router.get('/watchlist', platformController.getWatchlist);
router.post('/watchlist', platformController.addWatchlistItem);
router.delete('/watchlist/:id', platformController.removeWatchlistItem);

// Automatic Website Monitoring (explicit user consent required)
router.get('/monitoring', platformController.getMonitoredSites);
router.post('/monitoring', platformController.addMonitoredSite);
router.patch('/monitoring/:id', platformController.updateMonitoredSite);
router.post('/monitoring/:id/check', platformController.triggerMonitoredSiteCheck);
router.delete('/monitoring/:id', platformController.deleteMonitoredSite);

// Notifications
router.get('/notifications', platformController.getNotifications);
router.patch('/notifications/:id/read', platformController.markNotificationRead);
router.patch('/notifications/read-all', platformController.markAllNotificationsRead);

// Community & Phone Reporting
router.get('/community/reports', platformController.getCommunityReports);
router.post('/community/reports', platformController.createCommunityReport);
router.post('/community/phone-reports', platformController.reportPhoneNumber);

// Threat Intel, Assistant, Feedback
router.get('/threat-intel', platformController.getThreatIntelFeed);
router.post('/assistant/chat', optionalAssistantUpload, platformController.chatWithAssistant);
router.post('/feedback', platformController.submitFeedback);

module.exports = router;
