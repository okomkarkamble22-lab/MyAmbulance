import { io } from 'socket.io-client';
import environment from '../config/environment.js';

// Single shared Socket.IO client reusing the backend's HttpOnly JWT cookie authentication.
const socket = io(environment.socketUrl, {
  autoConnect: false,
  withCredentials: true,
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 10000,
  timeout: 10000
});

export const setSocketAuthToken = (token) => {
  if (token) socket.auth = { token };
  else socket.auth = {};
};

export const connectSocket = () => {
  if (!socket.connected && !socket.active) socket.connect();
  return socket;
};

export const disconnectSocket = () => {
  if (socket.connected || socket.active) socket.disconnect();
};

export default socket;
