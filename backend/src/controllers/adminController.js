const { User, Scan, ScamReport, Feedback, AuditLog, APIUsage, ModelVersion, Notification } = require('../models');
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
};
