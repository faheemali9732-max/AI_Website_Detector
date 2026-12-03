const { User, Scan, ScamReport, Feedback, AuditLog, APIUsage, ModelVersion, Notification, ProductCatalogCache } = require('../models');
const { getDatabaseStatus } = require('../config/db');
const { getAiEngineHealth } = require('../services/aiEngineClient');
const { getQueueStats } = require('../jobs/scanQueue');
const { getAllProviderStatuses } = require('../providers/commerceAndAiProviders');
const { broadcastAnnouncement } = require('../sockets/socketManager');
const { sendSuccess } = require('../utils/apiResponse');
const AppError = require('../utils/AppError');

async function getAdminAnalytics(_req, res, next) {
  try {
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const [
      totalUsers,
      activeUsers,
      totalScans,
      threatDistribution,
      scanTypeAnalytics,
      userGrowth,
      pendingReports,
    ] = await Promise.all([
      User.countDocuments({ status: { $ne: 'deleted' } }),
      User.countDocuments({ status: 'active' }),
      Scan.countDocuments(),
      Scan.aggregate([{ $group: { _id: '$riskCategory', count: { $sum: 1 } } }]),
      Scan.aggregate([{ $group: { _id: '$scanType', count: { $sum: 1 } } }, { $sort: { count: -1 } }]),
      User.aggregate([
        { $match: { createdAt: { $gte: sevenDaysAgo } } },
        { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
        { $sort: { _id: 1 } },
      ]),
      ScamReport.countDocuments({ moderationStatus: 'pending' }),
    ]);

    return sendSuccess(res, {
      message: 'Admin analytics retrieved.',
      data: {
        totalUsers,
        activeUsers,
        totalScans,
        pendingReports,
        threatDistribution: threatDistribution.map((r) => ({ name: r._id, value: r.count })),
        scanTypeAnalytics: scanTypeAnalytics.map((r) => ({ scanType: r._id, count: r.count })),
        userGrowth: userGrowth.map((r) => ({ date: r._id, users: r.count })),
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function listUsers(req, res, next) {
  try {
    const docs = await User.find({ status: { $ne: 'deleted' } }).sort({ createdAt: -1 }).limit(100);
    const users = docs.map((u) => u.toJSON());
    return sendSuccess(res, { message: 'Users listed.', data: { users } });
  } catch (err) {
    return next(err);
  }
}

async function updateUserStatusOrRole(req, res, next) {
  try {
    const { status, role } = req.body;
    const target = await User.findById(req.params.id);
    if (!target) throw new AppError('User not found.', 404, 'NOT_FOUND');

    if (target._id.toString() === req.user._id.toString() && status === 'suspended') {
      throw new AppError('Administrators cannot suspend their own account.', 400, 'INVALID_OPERATION');
    }

    if (status && ['active', 'suspended'].includes(status)) target.status = status;
    if (role && ['user', 'moderator', 'admin'].includes(role)) target.role = role;
    await target.save();

    await AuditLog.create({
      userId: req.user._id,
      action: 'ADMIN_USER_UPDATED',
      resourceType: 'User',
      resourceId: target._id.toString(),
      status: 'success',
      details: { status, role },
    });

    return sendSuccess(res, { message: 'User updated.', data: { user: target.toJSON() } });
  } catch (err) {
    return next(err);
  }
}

async function listScamReportsForModeration(_req, res, next) {
  try {
    const reports = await ScamReport.find().sort({ createdAt: -1 }).limit(100).lean();
    return sendSuccess(res, { message: 'Community reports listed.', data: { reports } });
  } catch (err) {
    return next(err);
  }
}

async function moderateScamReport(req, res, next) {
  try {
    const { moderationStatus, moderatorNote = '' } = req.body;
    if (!['pending', 'under_review', 'confirmed', 'rejected', 'duplicate'].includes(moderationStatus)) {
      throw new AppError('Invalid moderation status.', 400, 'VALIDATION_ERROR');
    }
    const report = await ScamReport.findByIdAndUpdate(
      req.params.id,
      {
        $set: {
          moderationStatus,
          moderatorNote,
          reviewedBy: req.user._id,
          reviewedAt: new Date(),
        },
      },
      { new: true }
    );
    if (!report) throw new AppError('Report not found.', 404, 'NOT_FOUND');

    await Notification.create({
      userId: report.userId,
      type: 'report_update',
      title: `Scam Report ${moderationStatus.toUpperCase()}`,
      message: `Your community report for "${report.target}" was updated to ${moderationStatus}.`,
      severity: moderationStatus === 'confirmed' ? 'success' : 'info',
      link: '/dashboard/community',
    });

    return sendSuccess(res, { message: 'Report moderation updated.', data: { report } });
  } catch (err) {
    return next(err);
  }
}

async function listFeedback(_req, res, next) {
  try {
    const items = await Feedback.find().sort({ createdAt: -1 }).limit(100).lean();
    return sendSuccess(res, { message: 'Feedback listed.', data: { items } });
  } catch (err) {
    return next(err);
  }
}

async function sendAdminAnnouncement(req, res, next) {
  try {
    const { title, message, severity = 'info' } = req.body;
    if (!title || !message) throw new AppError('Title and message are required.', 400, 'VALIDATION_ERROR');
    const activeUsers = await User.find({ status: 'active' }).select('_id').lean();
    if (activeUsers.length) {
      await Notification.insertMany(
        activeUsers.map((u) => ({
          userId: u._id,
          type: 'announcement',
          title,
          message,
          severity,
        }))
      );
    }
    broadcastAnnouncement({ title, message, severity, createdAt: new Date().toISOString() });
    return sendSuccess(res, { statusCode: 201, message: `Announcement delivered to ${activeUsers.length} active user(s).` });
  } catch (err) {
    return next(err);
  }
}

async function getAuditLogs(_req, res, next) {
  try {
    const logs = await AuditLog.find().sort({ createdAt: -1 }).limit(100).lean();
    return sendSuccess(res, { message: 'Security audit logs retrieved.', data: { logs } });
  } catch (err) {
    return next(err);
  }
}

async function getApiUsageAndModels(_req, res, next) {
  try {
    const [usageByProvider, models] = await Promise.all([
      APIUsage.aggregate([
        {
          $group: {
            _id: '$provider',
            calls: { $sum: 1 },
            avgLatencyMs: { $avg: '$latencyMs' },
            failures: { $sum: { $cond: ['$success', 0, 1] } },
          },
        },
      ]),
      ModelVersion.find().sort({ trainedAt: -1 }).lean(),
    ]);
    return sendSuccess(res, {
      message: 'API usage and AI models retrieved.',
      data: { usageByProvider, models },
    });
  } catch (err) {
    return next(err);
  }
}

async function getSystemHealth(_req, res, next) {
  try {
    const aiHealth = await getAiEngineHealth();
    return sendSuccess(res, {
      message: 'System health snapshot retrieved.',
      data: {
        database: getDatabaseStatus(),
        aiEngine: aiHealth,
        queue: getQueueStats(),
        providers: getAllProviderStatuses(),
        uptimeSeconds: Math.round(process.uptime()),
      },
    });
  } catch (err) {
    return next(err);
  }
}

function escapeRegexLiteral(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parseCsvRows(csvText) {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length < 2) return [];
  const splitLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = !inQuotes;
      } else if (ch === ',' && !inQuotes) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitLine(lines[0]).map((h) => h.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase());
  const rows = [];
  for (let i = 1; i < lines.length; i += 1) {
    const vals = splitLine(lines[i]);
    const obj = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = vals[idx] || '';
    });
    rows.push(obj);
  }
  return rows;
}

function buildAdminCatalogPayload(raw, adminUserId) {
  const rawCode = String(raw.code || raw.gtin || raw.barcode || '').trim();
  const cleanCode = rawCode.replace(/[\s-]/g, '');
  if (!cleanCode || cleanCode.length < 6 || cleanCode.length > 64 || !/^[A-Za-z0-9_.-]+$/.test(cleanCode)) {
    throw new AppError('Valid barcode/GTIN identifier (6-64 alphanumeric chars) is required.', 400, 'VALIDATION_ERROR');
  }
  const productName = String(raw.productName || raw.productname || raw.name || '').trim();
  if (!productName) {
    throw new AppError('Product name is required for catalog entries.', 400, 'VALIDATION_ERROR');
  }
  const parsedPrice = raw.price !== undefined && raw.price !== '' && raw.price !== null ? Number(raw.price) : null;
  const currency = String(raw.currency || 'USD').trim().toUpperCase().slice(0, 8) || 'USD';
  const imageUrl = raw.imageUrl || raw.imageurl ? String(raw.imageUrl || raw.imageurl).trim() : null;
  const officialWebsite = raw.officialWebsite || raw.officialwebsite ? String(raw.officialWebsite || raw.officialwebsite).trim() : null;
  if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
    throw new AppError('Image URL must begin with http:// or https://.', 400, 'VALIDATION_ERROR');
  }
  if (officialWebsite && !/^https?:\/\//i.test(officialWebsite)) {
    throw new AppError('Official website URL must begin with http:// or https://.', 400, 'VALIDATION_ERROR');
  }
  const fiveYearsFromNow = new Date(Date.now() + 5 * 365 * 24 * 60 * 60 * 1000);
  const detectedFmt =
    raw.codeFormat ||
    (cleanCode.length === 14 ? 'GTIN-14' : cleanCode.length === 13 ? 'EAN-13' : cleanCode.length === 12 ? 'UPC-A' : 'CODE_128');

  return {
    code: cleanCode,
    codeFormat: detectedFmt,
    found: true,
    matchedProvider: 'admin_catalog',
    sourceType: 'admin_entered',
    enteredByAdminId: adminUserId,
    productName: productName.slice(0, 200),
    brandName: String(raw.brandName || raw.brandname || raw.brand || '').trim().slice(0, 120) || null,
    manufacturerName: String(raw.manufacturerName || raw.manufacturername || raw.manufacturer || '').trim().slice(0, 160) || null,
    productCategory: String(raw.productCategory || raw.productcategory || raw.category || '').trim().slice(0, 120) || null,
    description: String(raw.description || '').trim().slice(0, 800) || null,
    imageUrl,
    officialWebsite,
    countryOfManufacture: String(raw.countryOfManufacture || raw.country || '').trim().slice(0, 100) || null,
    pricing: parsedPrice !== null && !Number.isNaN(parsedPrice) && parsedPrice >= 0
      ? { currency, observedLowest: parsedPrice, observedHighest: parsedPrice, scope: 'Administrator-entered reference price' }
      : raw.pricing || null,
    sourcesTried: [{ provider: 'admin_catalog', status: 'ok', note: 'Administrator-entered catalog record' }],
    expiresAt: fiveYearsFromNow,
  };
}

async function listCatalogProducts(req, res, next) {
  try {
    const q = String(req.query.q || '').trim();
    const filter = q
      ? {
          found: true,
          $or: [
            { code: new RegExp(escapeRegexLiteral(q), 'i') },
            { productName: new RegExp(escapeRegexLiteral(q), 'i') },
            { brandName: new RegExp(escapeRegexLiteral(q), 'i') },
            { manufacturerName: new RegExp(escapeRegexLiteral(q), 'i') },
          ],
        }
      : { found: true };
    const items = await ProductCatalogCache.find(filter).sort({ updatedAt: -1 }).limit(100).lean();
    return sendSuccess(res, { message: 'Catalog products listed.', data: { items } });
  } catch (err) {
    return next(err);
  }
}

async function upsertCatalogProduct(req, res, next) {
  try {
    const docData = buildAdminCatalogPayload(req.body || {}, req.user._id);
    const saved = await ProductCatalogCache.findOneAndUpdate(
      { code: docData.code },
      { $set: docData },
      { upsert: true, new: true, runValidators: true }
    );
    await AuditLog.create({
      userId: req.user._id,
      action: 'ADMIN_CATALOG_UPSERT',
      resourceType: 'ProductCatalogCache',
      resourceId: saved._id.toString(),
      status: 'success',
      details: { code: docData.code, productName: docData.productName },
    });
    return sendSuccess(res, { statusCode: 201, message: 'Catalog product saved.', data: { item: saved } });
  } catch (err) {
    return next(err);
  }
}

async function updateCatalogProduct(req, res, next) {
  try {
    const existing = await ProductCatalogCache.findById(req.params.id);
    if (!existing) throw new AppError('Catalog item not found.', 404, 'NOT_FOUND');
    const merged = buildAdminCatalogPayload({ ...existing.toObject(), ...(req.body || {}), code: existing.code }, req.user._id);
    Object.assign(existing, merged);
    await existing.save();
    return sendSuccess(res, { message: 'Catalog product updated.', data: { item: existing } });
  } catch (err) {
    return next(err);
  }
}

async function deleteCatalogProduct(req, res, next) {
  try {
    const removed = await ProductCatalogCache.findByIdAndDelete(req.params.id);
    if (!removed) throw new AppError('Catalog item not found.', 404, 'NOT_FOUND');
    await AuditLog.create({
      userId: req.user._id,
      action: 'ADMIN_CATALOG_DELETE',
      resourceType: 'ProductCatalogCache',
      resourceId: removed._id.toString(),
      status: 'success',
      details: { code: removed.code },
    });
    return sendSuccess(res, { message: 'Catalog product deleted.' });
  } catch (err) {
    return next(err);
  }
}

async function importCatalogProducts(req, res, next) {
  try {
    const { format = 'json', payload } = req.body || {};
    if (!payload) throw new AppError('Import payload (JSON array or CSV string) is required.', 400, 'VALIDATION_ERROR');

    let records = [];
    if (format === 'csv' || (typeof payload === 'string' && !payload.trim().startsWith('['))) {
      records = parseCsvRows(payload);
    } else if (Array.isArray(payload)) {
      records = payload;
    } else if (typeof payload === 'string') {
      try {
        const parsed = JSON.parse(payload);
        if (!Array.isArray(parsed)) throw new Error('JSON import must be an array of product objects');
        records = parsed;
      } catch (err) {
        throw new AppError(`Invalid JSON catalog payload: ${err.message}`, 400, 'VALIDATION_ERROR');
      }
    }

    if (!records.length) throw new AppError('No valid catalog rows found in import payload.', 400, 'VALIDATION_ERROR');
    if (records.length > 250) throw new AppError('Import batch exceeds limit of 250 records per request.', 400, 'VALIDATION_ERROR');

    let imported = 0;
    const errors = [];
    for (let i = 0; i < records.length; i += 1) {
      try {
        const docData = buildAdminCatalogPayload(records[i], req.user._id);
        await ProductCatalogCache.findOneAndUpdate(
          { code: docData.code },
          { $set: docData },
          { upsert: true, new: true, runValidators: true }
        );
        imported += 1;
      } catch (rowErr) {
        errors.push({ row: i + 1, reason: rowErr.message });
      }
    }

    await AuditLog.create({
      userId: req.user._id,
      action: 'ADMIN_CATALOG_IMPORT',
      resourceType: 'ProductCatalogCache',
      resourceId: 'bulk',
      status: imported > 0 ? 'success' : 'failed',
      details: { format, totalRows: records.length, imported, failed: errors.length },
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: `Imported ${imported} of ${records.length} catalog record(s).`,
      data: { imported, failed: errors.length, errors: errors.slice(0, 20) },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getAdminAnalytics,
  listUsers,
  updateUserStatusOrRole,
  listScamReportsForModeration,
  moderateScamReport,
  listFeedback,
  sendAdminAnnouncement,
  getAuditLogs,
  getApiUsageAndModels,
  getSystemHealth,
  listCatalogProducts,
  upsertCatalogProduct,
  updateCatalogProduct,
  deleteCatalogProduct,
  importCatalogProducts,
};
