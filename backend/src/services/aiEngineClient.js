const axios = require('axios');
const config = require('../config/env');

async function callAiEngine(endpointPath, payload = {}, timeoutMs = 6000) {
  if (config.isTest && process.env.ENABLE_AI_IN_TESTS !== 'true') {
    return {
      available: false,
      status: 'unavailable',
      reason: 'AI Engine external HTTP call disabled in isolated unit test mode.',
      data: null,
    };
  }

  try {
    const headers = {};
    if (config.aiInternalSecret) {
      headers['X-AI-Internal-Secret'] = config.aiInternalSecret;
    }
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
    return {
      available: false,
      status: 'error',
      httpStatus: res.status,
      reason: res.data?.error || `AI Engine returned HTTP ${res.status}`,
      data: null,
    };
  } catch (err) {
    return {
      available: false,
      status: 'unavailable',
      reason: `AI microservice unreachable (${err.code || err.message})`,
      data: null,
    };
  }
}

async function getAiEngineHealth() {
  try {
    const res = await axios.get(`${config.aiServiceUrl}/health`, { timeout: 2500 });
    return {
      available: res.status === 200,
      status: res.status === 200 ? 'ok' : 'degraded',
      details: res.data || null,
    };
  } catch (err) {
    return {
      available: false,
      status: 'unavailable',
      reason: err.code || err.message,
    };
  }
}

module.exports = {
  callAiEngine,
  getAiEngineHealth,
};
