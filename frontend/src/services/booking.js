import api from './api.js';

export const listBookings = (params = {}) => api.get('/bookings', { params });
export const getBooking = (bookingId) => api.get(`/bookings/${bookingId}`);
export const createBooking = (payload, idempotencyKey) => api.post('/bookings', payload, {
  headers: { 'Idempotency-Key': idempotencyKey }
});
export const acceptBooking = (bookingId) => api.patch(`/bookings/${bookingId}/accept`);
export const rejectBooking = (bookingId, reason) => api.patch(`/bookings/${bookingId}/reject`, { reason });
export const updateBookingStatus = (bookingId, status) => api.patch(`/bookings/${bookingId}/status`, { status });
export const cancelBooking = (bookingId, reason) => api.patch(`/bookings/${bookingId}/cancel`, { reason });
export const updateSimulationProgress = (bookingId, currentRouteIndex) => api.patch(`/bookings/${bookingId}/simulation`, { currentRouteIndex });

export default { listBookings, getBooking, createBooking, acceptBooking, rejectBooking, updateBookingStatus, cancelBooking, updateSimulationProgress };
