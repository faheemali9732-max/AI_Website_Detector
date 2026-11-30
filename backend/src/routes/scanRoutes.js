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

const fileUpload = createUploadMiddleware({ maxSizeMb: 10, allowedTypes: 'hash_only', maxFiles: 1 });
const mediaUpload = createUploadMiddleware({ maxSizeMb: 20, allowedTypes: 'media', maxFiles: 1 });
const imageMultiUpload = createUploadMiddleware({ maxSizeMb: 10, allowedTypes: 'image', maxFiles: 6 });
const evidenceUpload = createUploadMiddleware({ maxSizeMb: 10, allowedTypes: 'evidence', maxFiles: 6 });

// Helper that only runs Multer when request is multipart/form-data (preserves fast JSON path)
function optionalEvidenceUpload(req, res, next) {
  if (req.is('multipart/form-data')) {
    return evidenceUpload.array('evidenceFiles', 6)(req, res, next);
  }
  return next();
}

function optionalMultiOrSingleImage(req, res, next) {
  if (req.is('multipart/form-data')) {
    return imageMultiUpload.fields([
      { name: 'image', maxCount: 1 },
      { name: 'evidenceFiles', maxCount: 6 },
    ])(req, res, (err) => {
      if (err) return next(err);
      const list = [...(req.files?.image || []), ...(req.files?.evidenceFiles || [])];
      req.files = list;
      req.file = list[0] || null;
      return next();
    });
  }
  return next();
}

function optionalDocOrEvidence(req, res, next) {
  if (req.is('multipart/form-data')) {
    return evidenceUpload.fields([
      { name: 'document', maxCount: 1 },
      { name: 'evidenceFiles', maxCount: 6 },
    ])(req, res, (err) => {
      if (err) return next(err);
      const list = [...(req.files?.document || []), ...(req.files?.evidenceFiles || [])];
      req.files = list;
      req.file = list[0] || null;
      return next();
    });
  }
  return next();
}

router.post('/universal', scanLimiter, optionalEvidenceUpload, scanController.universalScan);
router.post('/website', scanLimiter, scanController.scanWebsite);
router.post('/link', scanLimiter, scanController.scanLink);
router.post('/product', scanLimiter, optionalEvidenceUpload, scanController.scanProduct);
router.post('/price', scanLimiter, optionalEvidenceUpload, scanController.scanPrice);
router.post('/shopping', scanLimiter, optionalEvidenceUpload, scanController.scanShopping);
router.post('/reviews', scanLimiter, optionalEvidenceUpload, scanController.scanReviews);
router.post('/phone', scanLimiter, scanController.scanPhone);
router.post('/email', scanLimiter, optionalEvidenceUpload, scanController.scanEmail);
router.post('/message', scanLimiter, optionalEvidenceUpload, scanController.scanMessage);
router.post('/qr', scanLimiter, optionalEvidenceUpload, scanController.scanQr);
router.post('/barcode', scanLimiter, optionalEvidenceUpload, scanController.scanBarcode);
router.post('/lookup-product', scanLimiter, scanController.lookupProduct);
router.post('/file', scanLimiter, fileUpload.single('file'), scanController.scanFile);
router.post('/image', scanLimiter, optionalMultiOrSingleImage, scanController.scanImage);
router.post('/deepfake', scanLimiter, mediaUpload.single('media'), scanController.scanDeepfake);
router.post('/fakenews', scanLimiter, optionalEvidenceUpload, scanController.scanFakeNews);
router.post('/social', scanLimiter, optionalEvidenceUpload, scanController.scanSocial);
router.post('/job', scanLimiter, optionalEvidenceUpload, scanController.scanJob);
router.post('/investment', scanLimiter, optionalEvidenceUpload, scanController.scanInvestment);
router.post('/payment', scanLimiter, optionalEvidenceUpload, scanController.scanPayment);
router.post('/domain', scanLimiter, scanController.scanDomain);
router.post('/breach', scanLimiter, scanController.scanBreach);
router.post('/password-check', scanLimiter, scanController.scanPassword);
router.post('/conversation', scanLimiter, scanController.scanConversation);
router.post('/document', scanLimiter, optionalDocOrEvidence, scanController.scanDocument);
router.post('/brand', scanLimiter, optionalEvidenceUpload, scanController.scanBrand);
router.post('/screenshot', scanLimiter, optionalEvidenceUpload, scanController.scanScreenshot);

router.get('/history', scanController.getScanHistory);
router.get('/:id', scanController.getScanById);
router.patch('/:id/favorite', scanController.toggleFavoriteScan);
router.post('/:id/share', scanController.createShareLink);
router.get('/:id/export', scanController.exportReport);
router.delete('/:id', scanController.deleteScan);

module.exports = router;
