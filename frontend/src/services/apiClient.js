import axios from 'axios';

const isProdBuild = Boolean(import.meta.env?.PROD);
const defaultHost = typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : 'localhost';
const defaultProto = typeof window !== 'undefined' && window.location?.protocol === 'https:' ? 'https:' : 'http:';

function normalizeApiBaseUrl(rawUrl) {
  const clean = String(rawUrl || '').trim().replace(/\/+$/, '');
  if (!clean) return isProdBuild ? '/api/v1' : `${defaultProto}//${defaultHost}:5000/api/v1`;
  return /\/api\/v1$/i.test(clean) ? clean : `${clean}/api/v1`;
}

const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

let inMemoryCsrfToken = null;
const SESSION_HINT_KEY = 'awd_session_active';
let inMemorySessionHint = false;

export function hasSessionHint() {
  try {
    if (typeof window !== 'undefined' && typeof window.localStorage?.getItem === 'function') {
      return window.localStorage.getItem(SESSION_HINT_KEY) === '1';
    }
  } catch {
    // Ignore storage access errors in restricted environments
  }
  return inMemorySessionHint;
}

export function setSessionHint(active) {
  inMemorySessionHint = Boolean(active);
  try {
    if (typeof window === 'undefined' || typeof window.localStorage?.setItem !== 'function') return;
    if (active) window.localStorage.setItem(SESSION_HINT_KEY, '1');
    else window.localStorage.removeItem(SESSION_HINT_KEY);
  } catch {
    // Ignore storage access errors in restricted environments
  }
}

export function setCsrfToken(token) {
  if (token) inMemoryCsrfToken = token;
}

function getCsrfFromCookie() {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)awd_csrf=([^;]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  timeout: 20000,
});

apiClient.interceptors.request.use((config) => {
  const method = (config.method || 'get').toUpperCase();
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const token = inMemoryCsrfToken || getCsrfFromCookie();
    if (token) {
      config.headers['X-CSRF-Token'] = token;
    }
  }
  return config;
});

let isRefreshing = false;
let refreshWaitQueue = [];

apiClient.interceptors.response.use(
  (response) => {
    const newCsrf = response.data?.data?.csrfToken;
    if (newCsrf) setCsrfToken(newCsrf);
    const reqUrl = response.config?.url || '';
    if (reqUrl.includes('/auth/logout')) {
      setSessionHint(false);
    } else if (response.data?.data?.user && (reqUrl.includes('/auth/login') || reqUrl.includes('/auth/verify-otp') || reqUrl.includes('/auth/me') || reqUrl.includes('/auth/refresh'))) {
      setSessionHint(true);
    }
    return response;
  },
  async (error) => {
    const original = error.config;
    const status = error.response?.status;
    const reqUrl = original?.url || '';
    const isAuthRoute = reqUrl.includes('/auth/login') || reqUrl.includes('/auth/refresh');
    const isGuestSessionProbe = reqUrl.includes('/auth/me') && !hasSessionHint();

    if (status === 401 && isGuestSessionProbe) {
      return Promise.reject(error);
    }

    if (status === 401 && !original._retry && !isAuthRoute) {
      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          refreshWaitQueue.push({ resolve, reject });
        }).then(() => apiClient(original));
      }

      original._retry = true;
      isRefreshing = true;

      try {
        const refreshRes = await axios.post(`${API_BASE_URL}/auth/refresh`, {}, { withCredentials: true });
        const csrf = refreshRes.data?.data?.csrfToken;
        if (csrf) setCsrfToken(csrf);
        setSessionHint(true);
        refreshWaitQueue.forEach((p) => p.resolve());
        refreshWaitQueue = [];
        return apiClient(original);
      } catch (refreshErr) {
        setSessionHint(false);
        refreshWaitQueue.forEach((p) => p.reject(refreshErr));
        refreshWaitQueue = [];
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  }
);

export function extractErrorMessage(err, fallback = 'An unexpected error occurred.') {
  return (
    err?.response?.data?.error?.message ||
    err?.response?.data?.message ||
    err?.message ||
    fallback
  );
}

export default apiClient;
