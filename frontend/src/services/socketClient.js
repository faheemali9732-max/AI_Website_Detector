import { io } from 'socket.io-client';

const defaultHost = typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : 'localhost';
const defaultProto = typeof window !== 'undefined' && window.location?.protocol === 'https:' ? 'https:' : 'http:';
let socket = null;

/**
 * Determine whether real-time Socket.IO transport is configured for this runtime.
 * Serverless static/function deployments without a dedicated socket server disable
 * `/socket.io/` polling cleanly and rely on API notification polling instead.
 */
export function isSocketSupported(env = import.meta.env) {
  if (env?.VITE_SOCKET_URL) return true;
  if (env?.VITE_ENABLE_SOCKETIO === 'true') return true;
  if (!env?.PROD) return true;
  return false;
}

export function resolveSocketUrl(env = import.meta.env) {
  if (env?.VITE_SOCKET_URL) return env.VITE_SOCKET_URL;
  if (!env?.PROD) return `${defaultProto}//${defaultHost}:5000`;
  return undefined;
}

export function connectSocket(env = import.meta.env) {
  if (!isSocketSupported(env)) {
    return null;
  }
  if (socket) {
    if (!socket.connected && !socket.active) {
      socket.connect();
    }
    return socket;
  }
  const targetUrl = resolveSocketUrl(env);
  const opts = {
    withCredentials: true,
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 2000,
  };
  socket = targetUrl ? io(targetUrl, opts) : io(opts);
  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}

export function getSocket() {
  return socket;
}
