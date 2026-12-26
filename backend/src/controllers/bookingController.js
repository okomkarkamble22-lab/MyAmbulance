import bookingService from '../services/bookingService.js';
import ApiResponse from '../utils/ApiResponse.js';
import { BOOKING_STATUS } from '../utils/constants.js';
import { emitBookingEvent } from '../sockets/realtimeEvents.js';

export const createBooking = async (request, response) => {
  const booking = await bookingService.createBooking(request.user, request.body, request.get('Idempotency-Key'));
  void emitBookingEvent(booking, 'created');
  return response.status(201).json(new ApiResponse({ booking }, 'Booking created'));
};

export const listBookings = async (request, response) => {
  const result = await bookingService.listBookings(request.user, request.query);
  return response.json(new ApiResponse(result, 'Bookings retrieved'));
};

export const getBooking = async (request, response) => {
  const booking = await bookingService.getBooking(request.params.bookingId, request.user);
  return response.json(new ApiResponse({ booking }, 'Booking retrieved'));
};

export const acceptBooking = async (request, response) => {
  const booking = await bookingService.transitionBooking(request.params.bookingId, request.user, BOOKING_STATUS.ACCEPTED);
  void emitBookingEvent(booking, 'accepted');
  return response.json(new ApiResponse({ booking }, 'Booking accepted'));
};

export const rejectBooking = async (request, response) => {
  const booking = await bookingService.transitionBooking(request.params.bookingId, request.user, BOOKING_STATUS.REJECTED, request.body.reason);
  void emitBookingEvent(booking, 'rejected');
  return response.json(new ApiResponse({ booking }, 'Booking rejected'));
};

export const updateBookingStatus = async (request, response) => {
  const booking = await bookingService.transitionBooking(request.params.bookingId, request.user, request.body.status);
  void emitBookingEvent(booking, request.body.status === BOOKING_STATUS.COMPLETED ? 'completed' : 'status');
  return response.json(new ApiResponse({ booking }, 'Booking status updated'));
};

export const cancelBooking = async (request, response) => {
  const booking = await bookingService.transitionBooking(request.params.bookingId, request.user, BOOKING_STATUS.CANCELLED, request.body.reason);
  void emitBookingEvent(booking, 'cancelled');
  return response.json(new ApiResponse({ booking }, 'Booking cancelled'));
};

export default { createBooking, listBookings, getBooking, acceptBooking, rejectBooking, updateBookingStatus, cancelBooking };
