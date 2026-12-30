import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
import crypto from 'crypto';
import multer from 'multer';
import AppError from '../utils/AppError.js';

const QUARANTINE_DIR = process.env.VERCEL
  ? path.join(os.tmpdir(), 'ai-website-detector-quarantine')
  : path.resolve(__dirname, '../../uploads/quarantine');

function ensureQuarantineDir() {
  try {
    fs.mkdirSync(QUARANTINE_DIR, { recursive: true });
  } catch {
    // Fallback if parent FS is restricted during static analysis
  }
}
ensureQuarantineDir();

const DANGEROUS_EXTENSIONS = new Set([
  '.exe',
  '.bat',
  '.cmd',
  '.com',
  '.msi',
  '.ps1',
  '.vbs',
  '.vbe',
  '.js',
  '.jse',
  '.wsf',
  '.scr',
  '.pif',
  '.dll',
  '.sys',
  '.sh',
]);

const ALLOWED_MIME_PREFIXES = ['image/', 'video/mp4', 'video/webm', 'application/pdf', 'text/plain', 'application/json', 'application/zip', 'application/octet-stream'];

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    ensureQuarantineDir();
    cb(null, QUARANTINE_DIR);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase().slice(0, 12);
    const safeName = `${Date.now()}-${crypto.randomBytes(12).toString('hex')}${ext}`;
    cb(null, safeName);
  },
});

function createUploadMiddleware({ maxSizeMb = 10, allowedTypes = 'general', maxFiles = 1 } = {}) {
  const effectiveMaxMb = process.env.VERCEL ? Math.min(maxSizeMb, 4) : maxSizeMb;
  return multer({
    storage,
    limits: {
      fileSize: effectiveMaxMb * 1024 * 1024,
      files: maxFiles,
    },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname || '').toLowerCase();
      if (allowedTypes === 'image') {
        const ok = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(file.mimetype);
        if (!ok) return cb(new AppError('Only PNG, JPEG, WEBP, or GIF images are permitted.', 400, 'INVALID_FILE_TYPE'));
        return cb(null, true);
      }
      if (allowedTypes === 'media') {
        const ok = ['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm'].includes(file.mimetype);
        if (!ok) return cb(new AppError('Only PNG, JPEG, WEBP, MP4, or WEBM files are permitted.', 400, 'INVALID_FILE_TYPE'));
        return cb(null, true);
      }
      if (allowedTypes === 'document') {
        const ok = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp', 'text/plain', 'message/rfc822'].includes(file.mimetype) || ext === '.eml';
        if (!ok) return cb(new AppError('Only PDF, PNG, JPEG, WEBP, TXT, or EML documents are permitted.', 400, 'INVALID_FILE_TYPE'));
        return cb(null, true);
      }
      if (allowedTypes === 'evidence') {
        const ok = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf', 'text/plain', 'message/rfc822'].includes(file.mimetype) || ext === '.eml';
        if (!ok) return cb(new AppError('Supported evidence formats: PNG, JPG, JPEG, WEBP, PDF, TXT, EML.', 400, 'INVALID_FILE_TYPE'));
        return cb(null, true);
      }
      if (DANGEROUS_EXTENSIONS.has(ext) && allowedTypes !== 'hash_only') {
        // Still allow hashing of quarantined files if explicitly uploaded to file scanner, never executed
      }
      const mimeOk = ALLOWED_MIME_PREFIXES.some((p) => file.mimetype.startsWith(p));
      if (!mimeOk && file.mimetype) {
        return cb(new AppError(`Unsupported file MIME type: ${file.mimetype}`, 400, 'INVALID_FILE_TYPE'));
      }
      return cb(null, true);
    },
  });
}

async function cleanupUploadedFile(filePath) {
  if (!filePath) return;
  try {
    const resolved = path.resolve(filePath);
    if (resolved.startsWith(QUARANTINE_DIR) && fs.existsSync(resolved)) {
      await fs.promises.unlink(resolved);
    }
  } catch {
    // Ignore cleanup errors
  }
}

async function cleanupUploadedFiles(files = []) {
  if (!Array.isArray(files)) return;
  for (const f of files) {
    await cleanupUploadedFile(f?.path || f);
  }
}

export {
  QUARANTINE_DIR,
  DANGEROUS_EXTENSIONS,
  createUploadMiddleware,
  cleanupUploadedFile,
  cleanupUploadedFiles,
};