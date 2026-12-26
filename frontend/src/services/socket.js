import { io } from 'socket.io-client';
import environment from '../config/environment.js';

const socket = io(environment.socketUrl, { autoConnect: false, withCredentials: true, reconnection: true, reconnectionAttempts: Infinity, timeout: 10000 });

export const connectSocket = () => { if (!socket.connected && !socket.active) socket.connect(); return socket; };
export const disconnectSocket = () => { if (socket.connected || socket.active) socket.disconnect(); };

export default socket;
