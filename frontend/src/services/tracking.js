import api from './api.js';

export const getBookingLocation = (bookingId) => api.get(`/tracking/bookings/${bookingId}/location`);

export default { getBookingLocation };
