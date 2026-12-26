import Booking from '../models/Booking.js';
import Driver from '../models/Driver.js';

let io;

export const setSocketServer = (server) => { io = server; return io; };
export const getSocketServer = () => io;

const bookingPayload = (booking, event) => ({
  bookingId: booking.id,
  bookingReference: booking.bookingReference,
  status: booking.status,
  updatedAt: booking.updatedAt || new Date().toISOString(),
  event
});

export const emitBookingEvent = async (booking, event) => {
  if (!io || !booking?.id) return;
  const payload = bookingPayload(booking, event);
  const emitTo = (room) => { io.to(room).emit('booking:status', payload); io.to(room).emit(`booking:${event}`, payload); };
  emitTo(`booking:${booking.id}`);
  const stored = await Booking.findById(booking.id).select('user driver').lean();
  if (stored?.user) emitTo(`user:${stored.user.toString()}`);
  if (stored?.driver) {
    const driver = await Driver.findById(stored.driver).select('user').lean();
    if (driver?.user) emitTo(`driver:${stored.driver.toString()}`);
  }
  if (event === 'created' || event === 'status' || event === 'completed' || event === 'cancelled') emitTo('admin');
};

export const emitLocationEvent = (location) => {
  if (!io || !location?.bookingId) return;
  const payload = {
    bookingId: location.bookingId,
    latitude: location.latitude,
    longitude: location.longitude,
    ...(location.accuracy == null ? {} : { accuracy: location.accuracy }),
    ...(location.heading == null ? {} : { heading: location.heading }),
    ...(location.speed == null ? {} : { speed: location.speed }),
    timestamp: location.recordedAt || new Date().toISOString(),
    isStale: false
  };
  io.to(`booking:${location.bookingId}`).emit('tracking:location', payload);
  io.to('admin').emit('tracking:location', payload);
};

export default { setSocketServer, getSocketServer, emitBookingEvent, emitLocationEvent };
