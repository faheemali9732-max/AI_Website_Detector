import { io } from 'socket.io-client';

const isProdBuild = Boolean(import.meta.env?.PROD);
const defaultHost = typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : 'localhost';
const defaultProto = typeof window !== 'undefined' && window.location?.protocol === 'https:' ? 'https:' : 'http:';
const SOCKET_URL =
  import.meta.env.VITE_SOCKET_URL ||
  (isProdBuild ? undefined : `${defaultProto}//${defaultHost}:5000`);
let socket = null;

export function connectSocket() {
  if (socket?.connected) return socket;
  const opts = {
    withCredentials: true,
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 2000,
  };
  socket = SOCKET_URL ? io(SOCKET_URL, opts) : io(opts);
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
