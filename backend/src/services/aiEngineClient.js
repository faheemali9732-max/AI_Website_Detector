const axios = require('axios');
const config = require('../config/env');

const TRANSIENT_NETWORK_CODES = new Set(['ECONNABORTED', 'ETIMEDOUT', 'ECONNRESET', 'EAI_AGAIN', 'ECONNREFUSED']);

function isTransientColdStartFailure(err, status) {
  if (status && [502, 503, 504].includes(status)) return true;
  if (!err) return false;
  return TRANSIENT_NETWORK_CODES.has(err.code) || /timeout/i.test(String(err.message || ''));
}

async function callAiEngine(endpointPath, payload = {}, timeoutMs = 9500) {
  if (config.isTest && process.env.ENABLE_AI_IN_TESTS !== 'true') {
    return {
      available: false,
      status: 'unavailable',
      reason: 'AI Engine external HTTP call disabled in isolated unit test mode.',
      data: null,
    };
  }

  const headers = {};
  if (config.aiInternalSecret) {
    headers['X-AI-Internal-Secret'] = config.aiInternalSecret;
  }

  let lastFailure = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await axios.post(`${config.aiServiceUrl}${endpointPath}`, payload, {
        timeout: timeoutMs,
        headers,
        validateStatus: () => true,
      });
      if (res.status >= 200 && res.status < 300 && res.data?.success) {
        return {
          available: true,
          status: 'ok',
          data: res.data.data,
          reason: null,
        };
      }
      lastFailure = {
        available: false,
        status: 'error',
        httpStatus: res.status,
        reason: res.data?.error || `AI Engine returned HTTP ${res.status}`,
        data: null,
      };
      if (!isTransientColdStartFailure(null, res.status) || attempt === 1) {
        return lastFailure;
      }
    } catch (err) {
      lastFailure = {
        available: false,
        status: 'unavailable',
        reason: `AI microservice unreachable (${err.code || err.message})`,
        data: null,
      };
      if (!isTransientColdStartFailure(err, null) || attempt === 1) {
        return lastFailure;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return lastFailure;
}

async function getAiEngineHealth() {
  let lastReason = 'unavailable';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await axios.get(`${config.aiServiceUrl}/health`, { timeout: 7500, validateStatus: () => true });
      if (res.status === 200) {
        return {
          available: true,
          status: 'ok',
          details: res.data || null,
        };
      }
      if (!isTransientColdStartFailure(null, res.status) || attempt === 1) {
        return {
          available: false,
          status: 'degraded',
          details: res.data || null,
        };
      }
      lastReason = `HTTP ${res.status}`;
    } catch (err) {
      lastReason = err.code || err.message;
      if (!isTransientColdStartFailure(err, null) || attempt === 1) {
        return {
          available: false,
          status: 'unavailable',
          reason: lastReason,
        };
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return {
    available: false,
    status: 'unavailable',
    reason: lastReason,
  };
}

module.exports = {
  callAiEngine,
  getAiEngineHealth,
};
