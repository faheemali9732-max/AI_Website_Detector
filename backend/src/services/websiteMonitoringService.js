const { MonitoredSite, Notification, User } = require('../models');
const { assertSafeExternalUrl } = require('../security/ssrfGuard');
const { analyzeWebsite } = require('./websiteIntelService');
const { sendEmail } = require('../providers/communicationProviders');
const { emitToUser } = require('../sockets/socketManager');
const logger = require('../config/logger');
const AppError = require('../utils/AppError');

let monitorTimer = null;
const activeChecks = new Set();

async function createOrUpdateMonitoredSite(userId, payload = {}) {
  const {
    url,
    label = '',
    intervalMinutes = 60,
    emailAlerts = true,
    inAppAlerts = true,
    consentGranted = false,
  } = payload;

  if (!url) throw new AppError('Website URL is required for monitoring.', 400, 'VALIDATION_ERROR');
  if (consentGranted !== true && consentGranted !== 'true') {
    throw new AppError(
      'Explicit monitoring consent is required before scheduling automated rescans.',
      400,
      'CONSENT_REQUIRED'
    );
  }

  const ssrf = await assertSafeExternalUrl(url);
  const normalizedUrl = ssrf.parsed.toString();
  const domain = ssrf.parsed.hostname.toLowerCase();
  const numericInterval = Math.min(10080, Math.max(15, Number(intervalMinutes) || 60));

  const site = await MonitoredSite.findOneAndUpdate(
    { userId, domain },
    {
      $set: {
        url: normalizedUrl,
        domain,
        label: String(label || domain).trim().slice(0, 120),
        consentGranted: true,
        intervalMinutes: numericInterval,
        emailAlerts: Boolean(emailAlerts),
        inAppAlerts: Boolean(inAppAlerts),
        isActive: true,
      },
      $setOnInsert: { nextCheckAt: new Date() },
    },
    { upsert: true, returnDocument: 'after', runValidators: true }
  );

  // Perform initial baseline check synchronously if history is empty
  if (!site.history?.length) {
    return runMonitorCheck(site._id, { userId });
  }
  return site.toObject();
}

async function listMonitoredSites(userId) {
  return MonitoredSite.find({ userId }).sort({ updatedAt: -1 }).lean();
}

async function toggleOrDeleteMonitoredSite(userId, id, { action = 'delete', isActive } = {}) {
  if (action === 'toggle') {
    const updated = await MonitoredSite.findOneAndUpdate(
      { _id: id, userId },
      { $set: { isActive: Boolean(isActive) } },
      { returnDocument: 'after' }
    ).lean();
    if (!updated) throw new AppError('Monitored site not found.', 404, 'NOT_FOUND');
    return updated;
  }
  const removed = await MonitoredSite.findOneAndDelete({ _id: id, userId }).lean();
  if (!removed) throw new AppError('Monitored site not found.', 404, 'NOT_FOUND');
  return removed;
}

async function runMonitorCheck(siteId, { userId = null, skipLiveFetch = false } = {}) {
  const key = String(siteId);
  if (activeChecks.has(key)) {
    return MonitoredSite.findById(siteId).lean();
  }
  activeChecks.add(key);

  try {
    const filter = userId ? { _id: siteId, userId } : { _id: siteId };
    const site = await MonitoredSite.findOne(filter);
    if (!site) throw new AppError('Monitored site not found.', 404, 'NOT_FOUND');
    if (!site.consentGranted) throw new AppError('Monitoring consent not granted.', 400, 'CONSENT_REQUIRED');

    const report = await analyzeWebsite(site.url, site.userId, { skipLiveFetch });
    const newScore = report.overallRiskScore;
    const newCat = report.riskCategory;
    const newHttpStatus = report.rawDetails?.httpStatus ?? null;
    const newSslValid = report.rawDetails?.sslDetails?.valid ?? null;

    const changes = [];
    if (site.lastRiskScore !== null && newScore !== null && Math.abs(newScore - site.lastRiskScore) >= 15) {
      changes.push(`Risk score shifted ${site.lastRiskScore} -> ${newScore}/100 (${newCat})`);
    }
    if (site.lastRiskCategory && site.lastRiskCategory !== newCat) {
      changes.push(`Risk level changed from ${site.lastRiskCategory} to ${newCat}`);
    }
    if (site.lastSslValid === true && newSslValid === false) {
      changes.push('SSL/TLS certificate became invalid or expired');
    }
    if (site.lastHttpStatus === 200 && newHttpStatus && newHttpStatus >= 400) {
      changes.push(`HTTP availability changed (200 -> ${newHttpStatus})`);
    }

    const changed = changes.length > 0;
    const now = new Date();
    const nextCheck = new Date(now.getTime() + (site.intervalMinutes || 60) * 60 * 1000);

    site.lastCheckedAt = now;
    site.nextCheckAt = nextCheck;
    site.lastRiskScore = newScore;
    site.lastRiskCategory = newCat;
    site.lastHttpStatus = newHttpStatus;
    site.lastSslValid = newSslValid;
    site.lastError = null;
    site.history.unshift({
      checkedAt: now,
      riskScore: newScore,
      riskCategory: newCat,
      httpStatus: newHttpStatus,
      sslValid: newSslValid,
      changed,
      changeSummary: changes.join('; ') || 'No significant state change',
    });
    if (site.history.length > 30) site.history = site.history.slice(0, 30);
    await site.save();

    if (changed || (newScore !== null && newScore >= 65)) {
      const alertTitle = `Website Monitor Alert: ${site.domain}`;
      const alertMsg = changes.length
        ? changes.join('. ')
        : `Scheduled monitoring recorded elevated risk score ${newScore}/100 (${newCat}).`;

      if (site.inAppAlerts) {
        const notif = await Notification.create({
          userId: site.userId,
          type: 'monitoring_alert',
          title: alertTitle,
          message: alertMsg,
          severity: (newScore || 0) >= 65 ? 'danger' : 'warning',
          link: '/dashboard/monitoring',
          metadata: { monitoredSiteId: site._id.toString(), domain: site.domain, riskScore: newScore },
        });
        emitToUser(site.userId, 'notification:new', notif);
      }

      if (site.emailAlerts) {
        const owner = await User.findById(site.userId).select('email').lean();
        if (owner?.email) {
          await sendEmail({
            to: owner.email,
            subject: `[AI Website Detector] ${alertTitle}`,
            text: `${alertMsg}\n\nTarget URL: ${site.url}\nReview in dashboard: /dashboard/monitoring`,
            html: `<p><strong>${alertTitle}</strong></p><p>${alertMsg}</p><p>Target: ${site.url}</p>`,
          }).catch((err) => logger.warn({ error: err.message }, 'Monitoring email alert delivery skipped/failed'));
        }
      }
    }

    return site.toObject();
  } finally {
    activeChecks.delete(key);
  }
}

async function processDueMonitors() {
  const now = new Date();
  const due = await MonitoredSite.find({
    isActive: true,
    consentGranted: true,
    nextCheckAt: { $lte: now },
  })
    .limit(5)
    .lean();

  for (const item of due) {
    try {
      await runMonitorCheck(item._id);
    } catch (err) {
      await MonitoredSite.updateOne(
        { _id: item._id },
        {
          $set: {
            lastError: err.message,
            lastCheckedAt: new Date(),
            nextCheckAt: new Date(Date.now() + (item.intervalMinutes || 60) * 60 * 1000),
          },
        }
      ).catch(() => {});
    }
  }
}

function initWebsiteMonitorScheduler() {
  if (monitorTimer || process.env.NODE_ENV === 'test') return;
  monitorTimer = setInterval(() => {
    processDueMonitors().catch((err) => logger.warn({ error: err.message }, 'Website monitor sweep error'));
  }, 60 * 1000);
  if (monitorTimer.unref) monitorTimer.unref();
}

module.exports = {
  createOrUpdateMonitoredSite,
  listMonitoredSites,
  toggleOrDeleteMonitoredSite,
  runMonitorCheck,
  processDueMonitors,
  initWebsiteMonitorScheduler,
};
