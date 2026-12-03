const axios = require('axios');
const { APIUsage } = require('../models');

const cacheStore = new Map();

function getCached(key) {
  const entry = cacheStore.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    cacheStore.delete(key);
    return null;
  }
  return entry.value;
}

function setCached(key, value, ttlMs = 5 * 60 * 1000) {
  if (cacheStore.size > 500) {
    const firstKey = cacheStore.keys().next().value;
    cacheStore.delete(firstKey);
  }
  cacheStore.set(key, { value, expiresAt: Date.now() + ttlMs });
}

const RETRYABLE_HTTP_STATUSES = new Set([429, 502, 503, 504]);

function computeBackoffMs(attempt, retryAfterHeader = null, baseDelayMs = 350) {
  const parsedRetryAfter = Number(retryAfterHeader);
  if (!Number.isNaN(parsedRetryAfter) && parsedRetryAfter > 0) {
    return Math.min(3500, parsedRetryAfter * 1000);
  }
  const jitter = Math.floor(Math.random() * 150);
  return Math.min(3500, baseDelayMs * 2 ** attempt + jitter);
}

async function executeProviderRequest({
  provider,
  endpoint,
  method = 'GET',
  headers = {},
  data = undefined,
  timeoutMs = 5000,
  retries = 1,
  retryBaseDelayMs = 350,
  treat404AsNotFound = false,
  cacheKey = null,
  cacheTtlMs = 5 * 60 * 1000,
  userId = null,
}) {
  if (cacheKey) {
    const cached = getCached(cacheKey);
    if (cached) {
      return { ...cached, cached: true };
    }
  }

  const start = Date.now();
  let lastError = null;
  let lastStatus = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const res = await axios({
        url: endpoint,
        method,
        headers,
        data,
        timeout: timeoutMs,
        validateStatus: () => true,
      });

      lastStatus = res.status;
      const latencyMs = Date.now() - start;
      try {
        await APIUsage.create({
          userId,
          provider,
          endpoint: endpoint.split('?')[0],
          method,
          statusCode: res.status,
          latencyMs,
          cached: false,
          success: res.status >= 200 && res.status < 400,
        });
      } catch {
        // Never fail scan on telemetry write failure
      }

      if (res.status >= 200 && res.status < 300) {
        const result = {
          provider,
          available: true,
          status: 'ok',
          httpStatus: res.status,
          data: res.data,
          reason: null,
          checkedAt: new Date().toISOString(),
        };
        if (cacheKey) setCached(cacheKey, result, cacheTtlMs);
        return result;
      }

      if (treat404AsNotFound && res.status === 404) {
        const notFoundRes = {
          provider,
          available: true,
          status: 'not_found',
          httpStatus: 404,
          data: res.data || null,
          reason: null,
          checkedAt: new Date().toISOString(),
        };
        if (cacheKey) setCached(cacheKey, notFoundRes, cacheTtlMs);
        return notFoundRes;
      }

      if (RETRYABLE_HTTP_STATUSES.has(res.status) && attempt < retries) {
        await new Promise((r) => setTimeout(r, computeBackoffMs(attempt, res.headers?.['retry-after'], retryBaseDelayMs)));
        continue;
      }

      if (res.status === 429) {
        return {
          provider,
          available: true,
          status: 'rate_limited',
          httpStatus: 429,
          data: null,
          reason: `${provider} rate limit exceeded (HTTP 429).`,
          checkedAt: new Date().toISOString(),
        };
      }

      lastError = `HTTP ${res.status}`;
      break;
    } catch (err) {
      lastError = err.code || err.message;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, computeBackoffMs(attempt, null, retryBaseDelayMs)));
      }
    }
  }

  return {
    provider,
    available: false,
    status: lastStatus === 503 ? 'service_unavailable' : 'error',
    httpStatus: lastStatus,
    data: null,
    reason: `${provider} request failed: ${lastError}`,
    checkedAt: new Date().toISOString(),
  };
}

function unavailableProvider(provider, reason) {
  return {
    provider,
    available: false,
    status: 'unavailable',
    data: null,
    reason: reason || `${provider} API credentials are not configured.`,
    checkedAt: new Date().toISOString(),
  };
}

module.exports = {
  executeProviderRequest,
  unavailableProvider,
  getCached,
  setCached,
};
