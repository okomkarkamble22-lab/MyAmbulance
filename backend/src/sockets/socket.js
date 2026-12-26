import jwt from 'jsonwebtoken';
import { Server } from 'socket.io';
import { isValidObjectId } from 'mongoose';
import corsOptions from '../config/cors.js';
import environment from '../config/environment.js';
import User, { USER_ROLES } from '../models/User.js';
import Driver from '../models/Driver.js';
import Booking from '../models/Booking.js';
import Ambulance from '../models/Ambulance.js';
import Hospital from '../models/Hospital.js';
import { BOOKING_STATUS, ACTIVE_BOOKING_STATUSES, DRIVER_EMPLOYMENT_STATUS, DRIVER_LICENCE_STATUS } from '../utils/constants.js';
import ApiError from '../utils/ApiError.js';
import trackingService from '../services/trackingService.js';
import { emitLocationEvent, setSocketServer } from './realtimeEvents.js';

const getCookieToken = (header = '') => {
  const pair = header.split(';').map((value) => value.trim()).find((value) => value.startsWith(`${environment.cookieName}=`));
  return pair ? decodeURIComponent(pair.slice(environment.cookieName.length + 1)) : null;
};

const getSocketToken = (socket) => socket.handshake.auth?.token
  || socket.handshake.headers?.authorization?.replace(/^Bearer\s+/i, '')
  || getCookieToken(socket.handshake.headers?.cookie || '');

const authenticateSocket = async (socket) => {
  const token = getSocketToken(socket);
  if (!token) throw new ApiError(401, 'Authentication required');
  const payload = jwt.verify(token, environment.jwtSecret);
  const user = await User.findById(payload.sub);
  if (!user?.isActive) throw new ApiError(401, 'Account is unavailable');
  if (user.passwordChangedAt && payload.iat * 1000 < user.passwordChangedAt.getTime()) throw new ApiError(401, 'Session expired');
  return user;
};

const hospitalCanAccessBooking = async (userId, booking) => {
  const ambulance = await Ambulance.findById(booking.ambulance).select('hospital');
  const hospitals = await Hospital.find({ ownerUser: userId, _id: { $in: [ambulance?.hospital, booking.destinationHospital] } }).select('_id').lean();
  return hospitals.length > 0;
};

const canAccessBooking = async (user, bookingId) => {
  if (!isValidObjectId(bookingId)) return null;
  const booking = await Booking.findById(bookingId);
  if (!booking) return null;
  if (user.role === USER_ROLES.ADMIN) return booking;
  if (user.role === USER_ROLES.PATIENT && booking.user?.toString() === user._id.toString()) return booking;
  if (user.role === USER_ROLES.DRIVER) {
    const driver = await Driver.findOne({ user: user._id }).select('+user');
    if (driver && booking.driver?.toString() === driver._id.toString()) return booking;
  }
  if (user.role === USER_ROLES.HOSPITAL && await hospitalCanAccessBooking(user._id, booking)) return booking;
  return null;
};

const reply = (ack, error, data = {}) => {
  if (typeof ack === 'function') ack(error ? { ok: false, error: error.message || 'Request rejected' } : { ok: true, ...data });
};

const createSocketHandlers = (io, socket) => {
  const rate = { lastLocationAt: 0 };
  socket.join(`user:${socket.user._id}`);
  if (socket.user.role === USER_ROLES.ADMIN) socket.join('admin');
  if (socket.user.role === USER_ROLES.DRIVER) Promise.resolve(Driver.findOne({ user: socket.user._id })).then((driver) => { if (driver) socket.join(`driver:${driver._id}`); }).catch(() => {});

  socket.on('booking:join', async (bookingId, ack) => {
    try {
      const booking = await canAccessBooking(socket.user, bookingId);
      if (!booking) throw new ApiError(403, 'You are not authorized to join this booking room');
      socket.join(`booking:${booking._id}`);
      try {
        const snapshot = await trackingService.getBookingLocation(booking._id, socket.user);
        if (snapshot.location?.isStale) socket.emit('tracking:stale', { bookingId: booking._id.toString(), timestamp: snapshot.location.recordedAt });
      } catch { /* Room authorization has already succeeded; a snapshot is supplementary. */ }
      reply(ack, null, { bookingId: booking._id.toString() });
    } catch (error) { reply(ack, error); }
  });

  socket.on('booking:leave', (bookingId, ack) => {
    if (!isValidObjectId(bookingId)) return reply(ack, new ApiError(400, 'Invalid booking ID'));
    socket.leave(`booking:${bookingId}`);
    return reply(ack, null, { bookingId });
  });

  socket.on('admin:join', (ack) => {
    if (socket.user.role !== USER_ROLES.ADMIN) return reply(ack, new ApiError(403, 'Admin access required'));
    socket.join('admin');
    return reply(ack, null);
  });

  socket.on('driver:location:update', async (input = {}, ack) => {
    try {
      if (socket.user.role !== USER_ROLES.DRIVER) throw new ApiError(403, 'Driver access required');
      if (Date.now() - rate.lastLocationAt < 1000) throw new ApiError(429, 'Location updates are limited to one per second');
      if (!input.bookingId || !isValidObjectId(input.bookingId) || !isValidObjectId(input.ambulanceId)
        || !Number.isFinite(Number(input.latitude)) || Number(input.latitude) < -90 || Number(input.latitude) > 90
        || !Number.isFinite(Number(input.longitude)) || Number(input.longitude) < -180 || Number(input.longitude) > 180) {
        throw new ApiError(400, 'Valid booking, ambulance and coordinates are required');
      }
      const driver = await Driver.findOne({ user: socket.user._id }).select('+assignedAmbulance +licenceVerificationStatus');
      if (!driver || driver.employmentStatus !== DRIVER_EMPLOYMENT_STATUS.ACTIVE || driver.licenceVerificationStatus !== DRIVER_LICENCE_STATUS.VERIFIED) throw new ApiError(403, 'Driver is not eligible to report location');
      const booking = await canAccessBooking(socket.user, input.bookingId);
      if (!booking || booking.status === BOOKING_STATUS.COMPLETED || booking.status === BOOKING_STATUS.CANCELLED || !ACTIVE_BOOKING_STATUSES.includes(booking.status)) throw new ApiError(409, 'Location can only be reported for an active trip');
      const result = await trackingService.recordLocation(socket.user, { ...input, latitude: Number(input.latitude), longitude: Number(input.longitude) });
      rate.lastLocationAt = Date.now();
      const location = { ...result.location, bookingId: input.bookingId, accuracy: input.accuracy, heading: input.heading, speed: input.speed };
      emitLocationEvent(location);
      reply(ack, null, { location });
    } catch (error) { reply(ack, error); }
  });
};

export const initializeSocket = (httpServer) => {
  const io = new Server(httpServer, { cors: corsOptions, allowEIO3: false });
  setSocketServer(io);
  io.use(async (socket, next) => {
    try { socket.user = await authenticateSocket(socket); return next(); } catch (error) {
      const authError = new Error(error.name === 'TokenExpiredError' ? 'Authentication expired' : (error.message || 'Authentication failed'));
      authError.data = { code: 'AUTHENTICATION_FAILED' };
      return next(authError);
    }
  });
  io.on('connection', (socket) => createSocketHandlers(io, socket));
  return io;
};

export default initializeSocket;
