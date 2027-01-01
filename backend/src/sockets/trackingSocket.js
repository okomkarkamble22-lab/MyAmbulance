import { isValidObjectId } from 'mongoose';
import environment from '../config/environment.js';
import Ambulance from '../models/Ambulance.js';
import Booking from '../models/Booking.js';
import Driver from '../models/Driver.js';
import Hospital from '../models/Hospital.js';
import { USER_ROLES } from '../models/User.js';
import trackingService from '../services/trackingService.js';
import ApiError from '../utils/ApiError.js';
import {
  DRIVER_EMPLOYMENT_STATUS,
  DRIVER_LICENCE_STATUS,
  LOCATION_REPORTING_STATUSES
} from '../utils/constants.js';
import { emitLocationEvent } from './realtimeEvents.js';

const driverLastLocationAt = new Map();

const reply = (ack, error, data = {}) => {
  if (typeof ack === 'function') {
    ack(error ? { ok: false, error: error.message || 'Request rejected', statusCode: error.statusCode || 400 } : { ok: true, ...data });
  }
};

const parseOptionalNumber = (value, { min, max, label }) => {
  if (value === undefined || value === null || value === '') return undefined;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new ApiError(400, `${label} must be a number between ${min} and ${max}`);
  }
  return parsed;
};

const loadDriverProfile = async (userId) => {
  const query = Driver.findOne({ user: userId });
  return typeof query?.select === 'function'
    ? query.select('+assignedAmbulance +licenceVerificationStatus')
    : query;
};

const hospitalCanAccessBooking = async (userId, booking) => {
  const ambulanceQuery = Ambulance.findById(booking.ambulance);
  const ambulance = typeof ambulanceQuery?.select === 'function'
    ? await ambulanceQuery.select('hospital')
    : await ambulanceQuery;
  const ids = [ambulance?.hospital, booking.destinationHospital].filter(Boolean);
  if (!ids.length) return false;
  const hospitalQuery = Hospital.find({ ownerUser: userId, _id: { $in: ids } });
  const hospitals = typeof hospitalQuery?.select === 'function'
    ? await hospitalQuery.select('_id').lean()
    : await hospitalQuery;
  return Array.isArray(hospitals) && hospitals.length > 0;
};

export const canAccessBooking = async (user, bookingId) => {
  if (!isValidObjectId(bookingId)) return null;
  const booking = await Booking.findById(bookingId);
  if (!booking) return null;
  if (user.role === USER_ROLES.ADMIN) return booking;
  if (user.role === USER_ROLES.PATIENT && booking.user?.toString() === user._id.toString()) return booking;
  if (user.role === USER_ROLES.DRIVER) {
    const driver = await loadDriverProfile(user._id);
    if (driver && booking.driver?.toString() === driver._id.toString()) return booking;
  }
  if (user.role === USER_ROLES.HOSPITAL && await hospitalCanAccessBooking(user._id, booking)) return booking;
  return null;
};

export const clearDriverRateLimit = (driverId) => {
  if (driverId) driverLastLocationAt.delete(driverId.toString());
  else driverLastLocationAt.clear();
};

export const registerTrackingHandlers = (io, socket) => {
  void io;

  socket.on('booking:join', async (bookingId, ack) => {
    try {
      const normalizedId = typeof bookingId === 'string' ? bookingId : bookingId?.bookingId;
      if (!normalizedId || !isValidObjectId(normalizedId)) {
        throw new ApiError(400, 'Invalid booking ID');
      }
      const booking = await canAccessBooking(socket.user, normalizedId);
      if (!booking) throw new ApiError(403, 'You are not authorized to join this booking room');
      const roomBookingId = booking._id.toString();
      socket.join(`booking:${roomBookingId}`);

      let latestLocation = null;
      try {
        const snapshot = await trackingService.getBookingLocation(booking._id, socket.user);
        if (snapshot?.location) {
          latestLocation = {
            bookingId: roomBookingId,
            latitude: snapshot.location.latitude,
            longitude: snapshot.location.longitude,
            ...(snapshot.location.accuracy != null ? { accuracy: snapshot.location.accuracy } : {}),
            ...(snapshot.location.heading != null ? { heading: snapshot.location.heading } : {}),
            ...(snapshot.location.speed != null ? { speed: snapshot.location.speed } : {}),
            timestamp: snapshot.location.recordedAt,
            isStale: Boolean(snapshot.location.isStale)
          };
          socket.emit('tracking:location', latestLocation);
          if (snapshot.location.isStale) {
            socket.emit('tracking:stale', { bookingId: roomBookingId, timestamp: snapshot.location.recordedAt });
          }
        }
      } catch {
        // Room authorization has already succeeded; snapshot fetch is supplementary.
      }
      reply(ack, null, { bookingId: roomBookingId, location: latestLocation });
    } catch (error) {
      reply(ack, error);
    }
  });

  socket.on('booking:leave', (bookingId, ack) => {
    const normalizedId = typeof bookingId === 'string' ? bookingId : bookingId?.bookingId;
    if (!normalizedId || !isValidObjectId(normalizedId)) {
      return reply(ack, new ApiError(400, 'Invalid booking ID'));
    }
    socket.leave(`booking:${normalizedId}`);
    return reply(ack, null, { bookingId: normalizedId });
  });

  socket.on('admin:join', (payloadOrAck, maybeAck) => {
    const ack = typeof payloadOrAck === 'function' ? payloadOrAck : maybeAck;
    if (socket.user.role !== USER_ROLES.ADMIN) {
      return reply(ack, new ApiError(403, 'Admin access required'));
    }
    socket.join('admin');
    return reply(ack, null, { room: 'admin' });
  });

  socket.on('driver:location:update', async (input, ack) => {
    let rateKey = null;
    let reservedAt = 0;
    try {
      if (socket.user.role !== USER_ROLES.DRIVER) {
        throw new ApiError(403, 'Driver access required');
      }
      if (!input || typeof input !== 'object') {
        throw new ApiError(400, 'Valid booking, ambulance and coordinates are required');
      }
      const { bookingId, ambulanceId } = input;
      const latitude = Number(input.latitude);
      const longitude = Number(input.longitude);
      const hasBookingId = bookingId !== undefined && bookingId !== null && bookingId !== '';
      if ((hasBookingId && (typeof bookingId !== 'string' || !isValidObjectId(bookingId)))
        || !ambulanceId || !isValidObjectId(ambulanceId)
        || !Number.isFinite(latitude) || latitude < -90 || latitude > 90
        || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        throw new ApiError(400, 'Valid ambulance and coordinates are required; booking ID is optional');
      }

      const accuracy = parseOptionalNumber(input.accuracy, { min: 0, max: 10000, label: 'Accuracy' });
      const heading = parseOptionalNumber(input.heading, { min: 0, max: 360, label: 'Heading' });
      const speed = parseOptionalNumber(input.speed, { min: 0, max: 1000, label: 'Speed' });

      const driver = await loadDriverProfile(socket.user._id);
      if (!driver || driver.employmentStatus !== DRIVER_EMPLOYMENT_STATUS.ACTIVE
        || driver.licenceVerificationStatus !== DRIVER_LICENCE_STATUS.VERIFIED) {
        throw new ApiError(403, 'Driver is not eligible to report location');
      }
      if (!driver.assignedAmbulance || driver.assignedAmbulance.toString() !== ambulanceId) {
        throw new ApiError(403, 'You may only report the location of your assigned Ambulance');
      }
     let booking = null;
      if (hasBookingId) {
        booking = await Booking.findById(bookingId);
        if (!booking || booking.driver?.toString() !== driver._id.toString()) {
          throw new ApiError(403, 'You are not assigned to this booking');
        }
        if (booking.ambulance?.toString() !== ambulanceId) {
          throw new ApiError(403, 'Booking does not use your assigned Ambulance');
        }
        if (!LOCATION_REPORTING_STATUSES.includes(booking.status)) {
          throw new ApiError(409, 'Location can only be reported for an accepted, arrived, or in-progress trip');
        }
      }

      // Atomic rate-limit reservation before awaiting persistence so concurrent emits cannot bypass throttling.
      const rateLimitMs = environment.locationRateLimitMs;
      rateKey = driver._id.toString();
      const now = Date.now();
      const previous = driverLastLocationAt.get(rateKey) || 0;
      if (now - previous < rateLimitMs) {
        throw new ApiError(429, `Location updates are limited to one per ${Math.max(1, Math.round(rateLimitMs / 1000))} second`);
      }
      driverLastLocationAt.set(rateKey, now);
      reservedAt = previous;
      const sanitizedInput = {
        ...(hasBookingId ? { bookingId } : {}),
        ambulanceId,
        latitude,
        longitude,
        ...(accuracy !== undefined ? { accuracy } : {}),
        ...(heading !== undefined ? { heading } : {}),
        ...(speed !== undefined ? { speed } : {})
      };
      const result = await trackingService.recordLocation(socket.user, sanitizedInput);
      const location = {
        ...result.location,
        ...(booking ? { bookingId: booking._id.toString() } : {})
      };
      if (booking) emitLocationEvent(location);
      reply(ack, null, { location });
    } catch (error) {
      // Restore previous timestamp only if this call reserved it and failed for a non-rate-limit reason.
      if (rateKey && error.statusCode !== 429 && error.statusCode !== undefined) {
        if (reservedAt === 0) driverLastLocationAt.delete(rateKey);
        else driverLastLocationAt.set(rateKey, reservedAt);
      }
      reply(ack, error);
    }
  });
};

const registerTrackingSocket = (io) => io;
export default registerTrackingSocket;
