const bcrypt = require('bcryptjs');
const {
  User,
  Session,
  Scan,
  Watchlist,
  Notification,
  ScamReport,
  PhoneReport,
  UserSettings,
  Feedback,
  AuditLog,
} = require('../models');
const config = require('../config/env');
const { normalizePhone, evaluatePasswordStrength, timingSafeEqualStr } = require('../security/cryptoUtils');
const { cleanupUploadedFiles } = require('../middleware/uploadMiddleware');
const { processEvidenceFiles, parseStructuredEntitiesFromText } = require('../services/evidenceProcessingService');
const { analyzeQrEvidence } = require('../services/qrEvidenceService');
const { getAllProviderStatuses } = require('../providers/commerceAndAiProviders');
const { handleAssistantChat } = require('../services/assistantService');
const {
  createOrUpdateMonitoredSite,
  listMonitoredSites,
  toggleOrDeleteMonitoredSite,
  runMonitorCheck,
  processDueMonitors,
} = require('../services/websiteMonitoringService');
const { sendSuccess } = require('../utils/apiResponse');
const AppError = require('../utils/AppError');

async function getDashboardStats(req, res, next) {
  try {
    const userId = req.user._id;
    const now = new Date();
    const sevenDaysAgo = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    const [
      totalScans,
      categoryCounts,
      productChecks,
      priceComparisons,
      recentScans,
      latestNotifications,
      weeklyRaw,
      monthlyRaw,
      watchlistCount,
    ] = await Promise.all([
      Scan.countDocuments({ userId }),
      Scan.aggregate([{ $match: { userId } }, { $group: { _id: '$riskCategory', count: { $sum: 1 } } }]),
      Scan.countDocuments({ userId, scanType: 'product' }),
      Scan.countDocuments({ userId, scanType: 'price' }),
      Scan.find({ userId }).sort({ createdAt: -1 }).limit(8).lean(),
      Notification.find({ userId }).sort({ createdAt: -1 }).limit(6).lean(),
      Scan.aggregate([
        { $match: { userId, createdAt: { $gte: sevenDaysAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            scans: { $sum: 1 },
            highRisk: { $sum: { $cond: [{ $eq: ['$riskCategory', 'High risk'] }, 1, 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Scan.aggregate([
        { $match: { userId, createdAt: { $gte: thirtyDaysAgo } } },
        {
          $group: {
            _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
            scans: { $sum: 1 },
            avgRisk: { $avg: '$riskScore' },
          },
        },
        { $sort: { _id: 1 } },
      ]),
      Watchlist.countDocuments({ userId }),
    ]);

    const dist = {
      'Low observed risk': 0,
      'Moderate risk': 0,
      Suspicious: 0,
      'High risk': 0,
      Inconclusive: 0,
    };
    for (const row of categoryCounts) {
      if (row._id in dist) dist[row._id] = row.count;
    }

    const recommendations = [];
    if (dist['High risk'] > 0) {
      recommendations.push('Review your high-risk scans and add suspicious domains or sellers to your Watchlist.');
    }
    if (totalScans === 0) {
      recommendations.push('Run your first scan using the Universal AI Scanner to verify a website, link, message, or QR code.');
    } else {
      recommendations.push('Export your verification reports in PDF, CSV, or JSON from Scan History for audit trails.');
    }
    recommendations.push('Never rely on HTTPS alone; always verify domain age, brand spelling, and payment instructions.');

    const webAndLinkScans = await Scan.countDocuments({ userId, scanType: { $in: ['website', 'domain', 'link'] } });
    const qrAndBrandScans = await Scan.countDocuments({ userId, scanType: { $in: ['qr', 'brand', 'screenshot'] } });

    return sendSuccess(res, {
      message: 'Dashboard statistics retrieved.',
      data: {
        totals: {
          totalScans,
          lowRiskScans: dist['Low observed risk'],
          moderateRiskScans: dist['Moderate risk'],
          suspiciousScans: dist.Suspicious,
          highRiskScans: dist['High risk'],
          inconclusiveScans: dist.Inconclusive,
          webAndLinkScans,
          qrAndBrandScans,
          productChecks,
          priceComparisons,
          watchlistCount,
        },
        threatDistribution: Object.entries(dist).map(([name, value]) => ({ name, value })),
        weeklyActivity: weeklyRaw.map((d) => ({ date: d._id, scans: d.scans, highRisk: d.highRisk })),
        monthlyTrends: monthlyRaw.map((d) => ({ date: d._id, scans: d.scans, avgRisk: d.avgRisk ? Number(d.avgRisk.toFixed(1)) : 0 })),
        recentScans,
        latestNotifications,
        recommendations,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function getProfile(req, res, next) {
  try {
    const user = await User.findById(req.user._id);
    const settings = await UserSettings.findOne({ userId: req.user._id });
    return sendSuccess(res, { message: 'Profile loaded.', data: { user, settings } });
  } catch (err) {
    return next(err);
  }
}

async function updateProfile(req, res, next) {
  try {
    const { firstName, middleName, lastName, avatarUrl, twoFactorEnabled } = req.body;
    const user = await User.findById(req.user._id);
    if (firstName) user.firstName = String(firstName).trim().slice(0, 60);
    if (middleName !== undefined) user.middleName = String(middleName).trim().slice(0, 60);
    if (lastName) user.lastName = String(lastName).trim().slice(0, 60);
    if (avatarUrl !== undefined) user.avatarUrl = String(avatarUrl).trim().slice(0, 500);
    if (typeof twoFactorEnabled === 'boolean') user.twoFactorEnabled = twoFactorEnabled;
    await user.save();
    return sendSuccess(res, { message: 'Profile updated.', data: { user } });
  } catch (err) {
    return next(err);
  }
}

async function changePassword(req, res, next) {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body;
    if (!currentPassword || !newPassword || newPassword !== confirmPassword) {
      throw new AppError('Valid current password and matching new passwords are required.', 400, 'VALIDATION_ERROR');
    }
    if (!evaluatePasswordStrength(newPassword).valid) {
      throw new AppError('New password does not meet complexity requirements.', 400, 'WEAK_PASSWORD');
    }
    const user = await User.findById(req.user._id).select('+passwordHash');
    const ok = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!ok) {
      throw new AppError('Current password is incorrect.', 401, 'INVALID_CREDENTIALS');
    }
    user.passwordHash = await bcrypt.hash(newPassword, 12);
    await user.save();
    await AuditLog.create({ userId: user._id, action: 'USER_PASSWORD_CHANGED', ipAddress: req.ip, status: 'success' });
    return sendSuccess(res, { message: 'Password updated successfully.' });
  } catch (err) {
    return next(err);
  }
}

async function getSettings(req, res, next) {
  try {
    const settings = await UserSettings.findOneAndUpdate(
      { userId: req.user._id },
      { $setOnInsert: { userId: req.user._id } },
      { upsert: true, new: true }
    );
    return sendSuccess(res, { message: 'Settings retrieved.', data: { settings } });
  } catch (err) {
    return next(err);
  }
}

async function updateSettings(req, res, next) {
  try {
    const { theme, language, currency, notifications, privacy } = req.body;
    const update = {};
    if (theme && ['dark', 'light'].includes(theme)) update.theme = theme;
    if (language && ['en', 'ur'].includes(language)) update.language = language;
    if (currency && ['PKR', 'USD', 'EUR', 'GBP'].includes(currency)) update.currency = currency;
    if (notifications && typeof notifications === 'object') update.notifications = notifications;
    if (privacy && typeof privacy === 'object') update.privacy = privacy;

    const settings = await UserSettings.findOneAndUpdate(
      { userId: req.user._id },
      { $set: update },
      { upsert: true, new: true }
    );
    return sendSuccess(res, { message: 'Settings updated.', data: { settings } });
  } catch (err) {
    return next(err);
  }
}

async function getSessionsAndLogins(req, res, next) {
  try {
    const [sessions, loginLogs] = await Promise.all([
      Session.find({ userId: req.user._id, revokedAt: null, expiresAt: { $gt: new Date() } }).sort({ lastUsedAt: -1 }).lean(),
      AuditLog.find({ userId: req.user._id, action: { $in: ['AUTH_LOGIN_SUCCESS', 'AUTH_LOGIN_FAILED'] } })
        .sort({ createdAt: -1 })
        .limit(15)
        .lean(),
    ]);
    return sendSuccess(res, {
      message: 'Sessions and login history retrieved.',
      data: {
        sessions: sessions.map((s) => ({ ...s, isCurrent: s._id.toString() === req.sessionId })),
        loginLogs,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function revokeSession(req, res, next) {
  try {
    await Session.updateOne({ _id: req.params.id, userId: req.user._id }, { $set: { revokedAt: new Date() } });
    return sendSuccess(res, { message: 'Session revoked.' });
  } catch (err) {
    return next(err);
  }
}

async function exportPersonalData(req, res, next) {
  try {
    const [user, settings, scans, watchlist, reports] = await Promise.all([
      User.findById(req.user._id).lean(),
      UserSettings.findOne({ userId: req.user._id }).lean(),
      Scan.find({ userId: req.user._id }).lean(),
      Watchlist.find({ userId: req.user._id }).lean(),
      ScamReport.find({ userId: req.user._id }).lean(),
    ]);
    return sendSuccess(res, {
      message: 'Personal data export prepared.',
      data: { exportedAt: new Date().toISOString(), user, settings, scans, watchlist, reports },
    });
  } catch (err) {
    return next(err);
  }
}

async function deleteAccount(req, res, next) {
  try {
    const { password } = req.body;
    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!password || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new AppError('Valid password confirmation is required to delete your account.', 401, 'INVALID_CREDENTIALS');
    }
    user.status = 'deleted';
    await user.save();
    await Session.updateMany({ userId: user._id }, { $set: { revokedAt: new Date() } });
    res.clearCookie('awd_access', { path: '/' });
    res.clearCookie('awd_refresh', { path: '/api/v1/auth' });
    return sendSuccess(res, { message: 'Account deactivated and scheduled for deletion.' });
  } catch (err) {
    return next(err);
  }
}

async function getWatchlist(req, res, next) {
  try {
    const items = await Watchlist.find({ userId: req.user._id }).sort({ createdAt: -1 }).lean();
    return sendSuccess(res, { message: 'Watchlist retrieved.', data: { items } });
  } catch (err) {
    return next(err);
  }
}

async function addWatchlistItem(req, res, next) {
  try {
    const { itemType, label, target, targetPrice = null, currency = 'USD' } = req.body;
    if (!itemType || !label || !target) {
      throw new AppError('itemType, label, and target are required.', 400, 'VALIDATION_ERROR');
    }
    const item = await Watchlist.findOneAndUpdate(
      { userId: req.user._id, target: target.trim() },
      { $set: { itemType, label: label.trim(), targetPrice, currency, alertsEnabled: true } },
      { upsert: true, new: true }
    );
    return sendSuccess(res, { statusCode: 201, message: 'Added to watchlist.', data: { item } });
  } catch (err) {
    return next(err);
  }
}

async function removeWatchlistItem(req, res, next) {
  try {
    await Watchlist.deleteOne({ _id: req.params.id, userId: req.user._id });
    return sendSuccess(res, { message: 'Removed from watchlist.' });
  } catch (err) {
    return next(err);
  }
}

async function getNotifications(req, res, next) {
  try {
    const [items, unreadCount] = await Promise.all([
      Notification.find({ userId: req.user._id }).sort({ createdAt: -1 }).limit(40).lean(),
      Notification.countDocuments({ userId: req.user._id, isRead: false }),
    ]);
    return sendSuccess(res, { message: 'Notifications retrieved.', data: { items, unreadCount } });
  } catch (err) {
    return next(err);
  }
}

async function markNotificationRead(req, res, next) {
  try {
    await Notification.updateOne({ _id: req.params.id, userId: req.user._id }, { $set: { isRead: true, readAt: new Date() } });
    return sendSuccess(res, { message: 'Notification marked as read.' });
  } catch (err) {
    return next(err);
  }
}

async function markAllNotificationsRead(req, res, next) {
  try {
    await Notification.updateMany({ userId: req.user._id, isRead: false }, { $set: { isRead: true, readAt: new Date() } });
    return sendSuccess(res, { message: 'All notifications marked as read.' });
  } catch (err) {
    return next(err);
  }
}

async function getCommunityReports(req, res, next) {
  try {
    const { category, status = 'confirmed' } = req.query;
    const filter = {};
    if (status === 'mine') {
      filter.userId = req.user._id;
    } else if (status === 'all' && ['admin', 'moderator'].includes(req.user.role)) {
      // admins/mods can view all
    } else {
      filter.moderationStatus = 'confirmed';
    }
    if (category) filter.category = category;

    const reports = await ScamReport.find(filter).sort({ createdAt: -1 }).limit(50).lean();
    return sendSuccess(res, {
      message: 'Community scam reports retrieved.',
      data: {
        reports,
        disclaimer: 'Only moderator-confirmed community reports are published publicly. Unverified allegations are never presented as established facts.',
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function createCommunityReport(req, res, next) {
  try {
    const { category, target, title, description, evidenceNotes = '' } = req.body;
    if (!category || !target || !title || !description) {
      throw new AppError('Category, target, title, and description are required.', 400, 'VALIDATION_ERROR');
    }
    const normalizedTarget = target.trim().toLowerCase();
    const existing = await ScamReport.findOne({ normalizedTarget, category, moderationStatus: { $in: ['pending', 'confirmed'] } });
    if (existing) {
      existing.upvotes += 1;
      await existing.save();
      return sendSuccess(res, {
        statusCode: 200,
        message: 'A report for this target already exists; your corroboration upvote has been recorded.',
        data: { report: existing, duplicateDetected: true },
      });
    }

    const report = await ScamReport.create({
      userId: req.user._id,
      category,
      target: target.trim(),
      normalizedTarget,
      title: title.trim(),
      description: description.trim(),
      evidenceNotes: evidenceNotes.trim(),
      moderationStatus: 'pending',
    });

    return sendSuccess(res, {
      statusCode: 201,
      message: 'Scam report submitted for moderator review.',
      data: { report, duplicateDetected: false },
    });
  } catch (err) {
    return next(err);
  }
}

async function reportPhoneNumber(req, res, next) {
  try {
    const { phoneNumber, countryCode = '+92', category, description } = req.body;
    if (!phoneNumber || !category || !description) {
      throw new AppError('Phone number, category, and description are required.', 400, 'VALIDATION_ERROR');
    }
    const normalizedPhone = phoneNumber.startsWith('+') ? `+${phoneNumber.replace(/[^\d]/g, '')}` : normalizePhone(countryCode, phoneNumber);
    const report = await PhoneReport.findOneAndUpdate(
      { normalizedPhone, reportedBy: req.user._id },
      { $set: { countryCode, category, description, moderationStatus: 'pending' } },
      { upsert: true, new: true }
    );
    return sendSuccess(res, { statusCode: 201, message: 'Phone spam report recorded.', data: { report } });
  } catch (err) {
    return next(err);
  }
}

async function getThreatIntelFeed(req, res, next) {
  try {
    const confirmedScams = await ScamReport.find({ moderationStatus: 'confirmed' }).sort({ updatedAt: -1 }).limit(15).lean();
    const providerStatuses = getAllProviderStatuses();
    return sendSuccess(res, {
      message: 'Threat intelligence overview retrieved.',
      data: {
        updatedAt: new Date().toISOString(),
        confirmedCommunityAlerts: confirmedScams,
        providerStatuses,
        advisories: [
          {
            id: 'adv-https',
            title: 'HTTPS Phishing Advisory',
            severity: 'high',
            summary: 'Over 80% of modern phishing sites use valid HTTPS certificates. Always verify domain age and exact spelling.',
            source: 'AI Website Detector Research',
          },
          {
            id: 'adv-otp',
            title: 'Regional Banking & Wallet OTP Social Engineering',
            severity: 'critical',
            summary: 'Never share 6-digit OTPs or MPINs for fake prize claims, BISP verification, or account-block threats.',
            source: 'AI Website Detector Advisory',
          },
        ],
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function chatWithAssistant(req, res, next) {
  const files = Array.isArray(req.files) ? req.files : [];
  try {
    const { message, scanId, language, ocrText = '', qrPayload = '' } = req.body;
    if ((!message || !String(message).trim()) && !files.length && !ocrText.trim() && !qrPayload.trim()) {
      throw new AppError('Message or supporting attachment is required.', 400, 'VALIDATION_ERROR');
    }

    let attachmentSummary = null;
    if (files.length || ocrText.trim() || qrPayload.trim()) {
      const ev = files.length ? await processEvidenceFiles(files, [], req.user._id) : null;
      const ocr = ocrText.trim() ? parseStructuredEntitiesFromText(ocrText) : null;
      const qr = qrPayload.trim() ? await analyzeQrEvidence({ decodedPayload: qrPayload.trim() }, req.user._id) : null;
      attachmentSummary = {
        files: ev?.metadataList || [],
        ocr,
        qr: qr ? { riskScore: qr.overallRiskScore, riskCategory: qr.riskCategory, factors: qr.riskFactors, details: qr.rawDetails } : null,
      };
    }

    const result = await handleAssistantChat(
      { message: message || 'Analyze attached evidence', scanId, language, attachmentSummary },
      req.user._id
    );
    await cleanupUploadedFiles(files);
    return sendSuccess(res, { message: 'Assistant response generated.', data: { ...result, attachmentSummary } });
  } catch (err) {
    return next(err);
  } finally {
    await cleanupUploadedFiles(files);
  }
}

async function submitFeedback(req, res, next) {
  try {
    const { scanId = null, category = 'general', rating, message } = req.body;
    if (!rating || !message) throw new AppError('Rating and feedback message are required.', 400, 'VALIDATION_ERROR');
    const feedback = await Feedback.create({ userId: req.user._id, scanId, category, rating, message });
    return sendSuccess(res, { statusCode: 201, message: 'Feedback submitted.', data: { feedback } });
  } catch (err) {
    return next(err);
  }
}

async function getMonitoredSites(req, res, next) {
  try {
    const sites = await listMonitoredSites(req.user._id);
    return sendSuccess(res, { message: 'Monitored sites retrieved.', data: { sites } });
  } catch (err) {
    return next(err);
  }
}

async function addMonitoredSite(req, res, next) {
  try {
    const site = await createOrUpdateMonitoredSite(req.user._id, req.body || {});
    return sendSuccess(res, { statusCode: 201, message: 'Website monitoring scheduled.', data: { site } });
  } catch (err) {
    return next(err);
  }
}

async function updateMonitoredSite(req, res, next) {
  try {
    const site = await toggleOrDeleteMonitoredSite(req.user._id, req.params.id, {
      action: 'toggle',
      isActive: req.body?.isActive,
    });
    return sendSuccess(res, { message: 'Monitoring status updated.', data: { site } });
  } catch (err) {
    return next(err);
  }
}

async function triggerMonitoredSiteCheck(req, res, next) {
  try {
    const site = await runMonitorCheck(req.params.id, { userId: req.user._id });
    return sendSuccess(res, { message: 'Manual website monitor check completed.', data: { site } });
  } catch (err) {
    return next(err);
  }
}

async function deleteMonitoredSite(req, res, next) {
  try {
    await toggleOrDeleteMonitoredSite(req.user._id, req.params.id, { action: 'delete' });
    return sendSuccess(res, { message: 'Removed from website monitoring.' });
  } catch (err) {
    return next(err);
  }
}

async function runScheduledMonitorsCron(req, res, next) {
  try {
    if (!config.cronSecret) {
      throw new AppError('CRON_SECRET is not configured on the backend environment.', 503, 'CRON_UNCONFIGURED');
    }
    const authHeader = String(req.headers.authorization || '');
    const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const provided = String(bearer || req.headers['x-cron-secret'] || '').trim();
    if (!provided || !timingSafeEqualStr(provided, config.cronSecret)) {
      throw new AppError('Unauthorized scheduled monitoring cron trigger.', 401, 'UNAUTHORIZED_CRON');
    }
    await processDueMonitors();
    return sendSuccess(res, {
      message: 'Due website monitor checks completed.',
      data: { checkedAt: new Date().toISOString() },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  getDashboardStats,
  getProfile,
  updateProfile,
  changePassword,
  getSettings,
  updateSettings,
  getSessionsAndLogins,
  revokeSession,
  exportPersonalData,
  deleteAccount,
  getWatchlist,
  addWatchlistItem,
  removeWatchlistItem,
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  getCommunityReports,
  createCommunityReport,
  reportPhoneNumber,
  getThreatIntelFeed,
  chatWithAssistant,
  submitFeedback,
  getMonitoredSites,
  addMonitoredSite,
  updateMonitoredSite,
  triggerMonitoredSiteCheck,
  deleteMonitoredSite,
  runScheduledMonitorsCron,
};
