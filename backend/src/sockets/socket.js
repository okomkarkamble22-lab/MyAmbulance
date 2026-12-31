import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import { isValidObjectId } from 'mongoose';
import corsOptions from '../config/cors.js';
import environment from '../config/environment.js';
import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import { joinRoleRooms, resolveRoleRoomMetadata } from './notificationSocket.js';
import { registerTrackingHandlers } from './trackingSocket.js';
import { setSocketServer } from './realtimeEvents.js';
import { registerDriverSocket, unregisterDriverSocket } from './driverPresence.js';

const getCookieToken = (header = '') => {
  const pair = header
    .split(';')
    .map((value) => value.trim())
    .find((value) => value.startsWith(`${environment.cookieName}=`));
  return pair ? decodeURIComponent(pair.slice(environment.cookieName.length + 1)) : null;
};

const getSocketToken = (socket) => socket.handshake.auth?.token
  || socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '')
  || getCookieToken(socket.handshake.headers?.cookie || '');

const authenticateSocket = async (socket) => {
  const token = getSocketToken(socket);
  if (!token) throw new ApiError(401, 'Authentication required');
  const payload = jwt.verify(token, environment.jwtSecret);
  if (!payload?.sub || !isValidObjectId(payload.sub)) {
    throw new ApiError(401, 'Invalid authentication token');
  }
  const user = await User.findById(payload.sub);
  if (!user?.isActive) throw new ApiError(401, 'Account is unavailable');
  if (user.passwordChangedAt && payload.iat * 1000 < user.passwordChangedAt.getTime()) {
    throw new ApiError(401, 'Session expired');
  }
  return user;
};

export const initializeSocket = (httpServer) => {
  const io = new Server(httpServer, {
    cors: corsOptions,
    allowEIO3: false,
    pingInterval: 25000,
    pingTimeout: 20000
  });
  setSocketServer(io);

  io.use(async (socket, next) => {
    try {
      socket.user = await authenticateSocket(socket);
      const roomMetadata = await resolveRoleRoomMetadata(socket.user);
      socket.driverId = roomMetadata.driverId;
      socket.hospitalIds = roomMetadata.hospitalIds;
      return next();
    } catch (error) {
      const message = error.name === 'TokenExpiredError'
        ? 'Authentication expired'
        : (error.message || 'Authentication failed');
      const authError = new Error(message);
      authError.data = { code: 'AUTHENTICATION_FAILED' };
      return next(authError);
    }
  });

io.on('connection', (socket) => {
  joinRoleRooms(socket);

  if (socket.driverId) {
    registerDriverSocket(socket.driverId, socket.id);
  }

  registerTrackingHandlers(io, socket);

  socket.on('disconnect', () => {
    if (socket.driverId) {
      unregisterDriverSocket(socket.driverId, socket.id);
    }
  });
});

  return io;
};

export default initializeSocket;
