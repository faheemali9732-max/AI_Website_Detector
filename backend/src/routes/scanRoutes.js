const express = require('express');
const scanController = require('../controllers/scanController');
const { requireAuth } = require('../middleware/authMiddleware');
const { scanLimiter } = require('../middleware/rateLimiters');
const { createUploadMiddleware } = require('../middleware/uploadMiddleware');

const router = express.Router();

// Public shared report endpoint (tokenized)
router.get('/shared/:token', scanController.getSharedScan);

// All other scan operations require authentication
router.use(requireAuth);

const evidenceUpload = createUploadMiddleware({ maxSizeMb: 4, allowedTypes: 'evidence', maxFiles: 6 });

// Helper that only runs Multer when request is multipart/form-data (preserves fast JSON path)
function optionalEvidenceUpload(req, res, next) {
  if (req.is('multipart/form-data')) {
    return evidenceUpload.array('evidenceFiles', 6)(req, res, next);
  }
  return next();
}

router.post('/universal', scanLimiter, optionalEvidenceUpload, scanController.universalScan);
router.post('/website', scanLimiter, scanController.scanWebsite);
router.post('/link', scanLimiter, scanController.scanLink);
router.post('/email', scanLimiter, optionalEvidenceUpload, scanController.scanEmail);
router.post('/message', scanLimiter, optionalEvidenceUpload, scanController.scanMessage);
router.post('/qr', scanLimiter, optionalEvidenceUpload, scanController.scanQr);
router.post('/payment', scanLimiter, optionalEvidenceUpload, scanController.scanPayment);
router.post('/domain', scanLimiter, scanController.scanDomain);
router.post('/brand', scanLimiter, optionalEvidenceUpload, scanController.scanBrand);
router.post('/screenshot', scanLimiter, optionalEvidenceUpload, scanController.scanScreenshot);
router.post('/history-intel', scanLimiter, scanController.scanWebsiteHistory);
router.post('/geolocation', scanLimiter, scanController.scanWebsiteGeoLocation);

router.get('/history', scanController.getScanHistory);
router.get('/:id', scanController.getScanById);
router.patch('/:id/favorite', scanController.toggleFavoriteScan);
router.post('/:id/share', scanController.createShareLink);
router.get('/:id/export', scanController.exportReport);
router.delete('/:id', scanController.deleteScan);

module.exports = { router };
