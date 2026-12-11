import { io } from 'socket.io-client';

const API_BASE_URL = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

function getNamespaceUrl(namespace) {
  return API_BASE_URL ? `${API_BASE_URL}${namespace}` : namespace;
}

export function createStaffSocket(token) {
  return io(getNamespaceUrl('/staff'), {
    auth: { token },
    autoConnect: true,
    reconnection: true,
    forceNew: true,
    transports: ['websocket', 'polling'],
    withCredentials: true,
  });
}

export function createBoardSocket() {
  return io(getNamespaceUrl('/board'), {
    autoConnect: true,
    reconnection: true,
    forceNew: true,
    transports: ['websocket', 'polling'],
    withCredentials: true,
  });
}
