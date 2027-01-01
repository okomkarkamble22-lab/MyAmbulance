import Ambulance from '../models/Ambulance.js';
import Booking from '../models/Booking.js';
import Driver from '../models/Driver.js';
import Hospital from '../models/Hospital.js';
import notificationService from '../services/notificationService.js';

let io;

export const setSocketServer = (server) => { io = server; return io; };
export const getSocketServer = () => io;

const bookingPayload = (booking, event, extras = {}) => ({
  bookingId: booking.id.toString(),
  bookingReference: booking.bookingReference,
  status: booking.status,
  updatedAt: booking.updatedAt || new Date().toISOString(),
  event,
  ...(booking.dispatch ? { dispatch: booking.dispatch } : {}),
  ...(booking.driverDetails ? { driverDetails: booking.driverDetails } : {}),
  ...(booking.ambulanceDetails ? { ambulanceDetails: booking.ambulanceDetails } : {}),
  ...(booking.destinationHospitalDetails ? { destinationHospitalDetails: booking.destinationHospitalDetails } : {}),
  ...(booking.estimatedDistance != null ? { estimatedDistance: booking.estimatedDistance } : {}),
  ...(booking.actualDistance != null ? { actualDistance: booking.actualDistance } : {}),
  ...(booking.pricePerKm != null ? { pricePerKm: booking.pricePerKm } : {}),
  ...(booking.estimatedFare != null ? { estimatedFare: booking.estimatedFare } : {}),
  ...(booking.finalFare != null ? { finalFare: booking.finalFare } : {}),
  ...(booking.fareCalculatedAt ? { fareCalculatedAt: booking.fareCalculatedAt } : {}),
  ...(booking.simulation ? { simulation: booking.simulation } : {}),
  ...extras
});

const safeEmitToRoom = (room, event, payload) => {
  if (!io || !room) return;
  io.to(room).emit('booking:status', payload);
  if (event && event !== 'status') {
    io.to(room).emit(`booking:${event}`, payload);
  }
};

export const emitBookingEvent = async (booking, event = 'status', extras = {}) => {
  if (!booking?.id) return;
  try {
    const payload = bookingPayload(booking, event, extras);
    const rooms = new Set([`booking:${payload.bookingId}`, 'admin']);

    const stored = await Booking.findById(booking.id)
      .select('user driver ambulance destinationHospital')
      .lean();

    if (stored?.user) rooms.add(`user:${stored.user.toString()}`);
    if (stored?.driver) rooms.add(`driver:${stored.driver.toString()}`);
    if (stored?.destinationHospital) rooms.add(`hospital:${stored.destinationHospital.toString()}`);
    if (stored?.ambulance) {
      const ambulance = await Ambulance.findById(stored.ambulance).select('hospital').lean();
      if (ambulance?.hospital) rooms.add(`hospital:${ambulance.hospital.toString()}`);
    }
    void (async () => {
      const driver = stored?.driver ? await Driver.findById(stored.driver).select('+user').lean() : null;
      const ambulance = stored?.ambulance ? await Ambulance.findById(stored.ambulance).select('hospital').lean() : null;
      const hospital = ambulance?.hospital ? await Hospital.findById(ambulance.hospital).select('+ownerUser').lean() : null;
      await notificationService.notifyBookingEvent({ ...booking, id: payload.bookingId, user: stored?.user, driverUser: driver?.user, hospitalOwner: hospital?.ownerUser }, event, `Booking ${payload.bookingReference} is now ${payload.status}.`);
    })().catch(() => {});

    if (!io) return;

    for (const room of rooms) {
      safeEmitToRoom(room, event, payload);
    }
  } catch (error) {
    // Real-time notifications must never break already-committed REST transactions.
    if (process.env.NODE_ENV !== 'test') {
      console.error('Failed to broadcast booking event:', error.message);
    }
  }
};

/**
 * Sends a targeted incoming dispatch offer ONLY to the currently offered Driver's
 * authorized room. Never broadcasts offers to unrelated Drivers or admin rooms.
 */
export const emitDispatchOffer = (driverId, offerPayload) => {
  if (!io || !driverId || !offerPayload?.bookingId) return;
  io.to(`driver:${driverId.toString()}`).emit('dispatch:offer', offerPayload);
};

/**
 * Closes an active offer card on a specific Driver's dashboard (accepted, rejected,
 * timed out, or cancelled).
 */
export const emitDispatchOfferClosed = (driverId, { bookingId, reason, attempt }) => {
  if (!io || !driverId || !bookingId) return;
  io.to(`driver:${driverId.toString()}`).emit('dispatch:offer:closed', {
    bookingId: bookingId.toString(),
    reason,
    attempt,
    closedAt: new Date().toISOString()
  });
};

/**
 * Notifies the booking's User and Admin when an offer rolls over to another Driver
 * or when no eligible Driver remains.
 */
export const emitDispatchStateToSubscribers = async (booking, event, extras = {}) => {
  if (!io || !booking?.id) return;
  try {
    const payload = bookingPayload(booking, event, extras);
    const rooms = new Set([`booking:${payload.bookingId}`, 'admin']);
    const stored = await Booking.findById(booking.id).select('user destinationHospital').lean();
    if (stored?.user) rooms.add(`user:${stored.user.toString()}`);
    if (stored?.destinationHospital) rooms.add(`hospital:${stored.destinationHospital.toString()}`);
    for (const room of rooms) {
      io.to(room).emit(event, payload);
    }
  } catch (error) {
    if (process.env.NODE_ENV !== 'test') {
      console.error('Failed to emit dispatch state event:', error.message);
    }
  }
};

export const emitLocationEvent = (location) => {
  if (!io || !location?.bookingId) return;
  const bookingId = location.bookingId.toString();
  const payload = {
    bookingId,
    latitude: location.latitude,
    longitude: location.longitude,
    ...(location.accuracy != null ? { accuracy: location.accuracy } : {}),
    ...(location.heading != null ? { heading: location.heading } : {}),
    ...(location.speed != null ? { speed: location.speed } : {}),
    timestamp: location.recordedAt || location.timestamp || new Date().toISOString(),
    isStale: false
  };
  io.to(`booking:${bookingId}`).emit('tracking:location', payload);
  io.to('admin').emit('tracking:location', payload);
};

export const emitStaleEvent = (bookingId, timestamp) => {
  if (!io || !bookingId) return;
  const id = bookingId.toString();
  const payload = { bookingId: id, timestamp: timestamp || new Date().toISOString() };
  io.to(`booking:${id}`).emit('tracking:stale', payload);
  io.to('admin').emit('tracking:stale', payload);
};

export default {
  setSocketServer,
  getSocketServer,
  emitBookingEvent,
  emitDispatchOffer,
  emitDispatchOfferClosed,
  emitDispatchStateToSubscribers,
  emitLocationEvent,
  emitStaleEvent
};
