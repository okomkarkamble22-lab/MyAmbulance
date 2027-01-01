import bookingService from '../services/bookingService.js';
import dispatchService from '../services/dispatchService.js';
import ApiResponse from '../utils/ApiResponse.js';
import { BOOKING_STATUS } from '../utils/constants.js';
import { emitBookingEvent, emitDispatchOfferClosed } from '../sockets/realtimeEvents.js';

export const createBooking = async (request, response) => {
  const created = await bookingService.createBooking(request.user, request.body, request.get('Idempotency-Key'));
  const booking = await dispatchService.enrichBookingResponse(created).catch(() => created);
  void emitBookingEvent(booking, 'created');
  if (booking.status === BOOKING_STATUS.PENDING && booking.driverId) {
    void dispatchService.emitOfferForBooking(booking);
    if (booking.dispatch?.expiresAt) {
      dispatchService.scheduleOfferTimeout(booking.id, booking.dispatch.attempt || 1, booking.dispatch.expiresAt);
    }
  }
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
  const booking = await dispatchService.acceptOffer(request.params.bookingId, request.user);
  return response.json(new ApiResponse({ booking }, 'Booking accepted'));
};

export const rejectBooking = async (request, response) => {
  const booking = await dispatchService.rejectOffer(request.params.bookingId, request.user, request.body.reason);
  const message = booking?.status === BOOKING_STATUS.REJECTED
    ? 'Booking rejected; no other eligible Driver is available'
    : 'Booking declined and re-dispatched to next eligible Driver';
  return response.json(new ApiResponse({ booking }, message));
};

export const updateBookingStatus = async (request, response) => {
  const booking = await bookingService.transitionBooking(request.params.bookingId, request.user, request.body.status);
  void emitBookingEvent(booking, request.body.status === BOOKING_STATUS.COMPLETED ? 'completed' : 'status');
  return response.json(new ApiResponse({ booking }, 'Booking status updated'));
};

export const cancelBooking = async (request, response) => {
  const booking = await bookingService.transitionBooking(request.params.bookingId, request.user, BOOKING_STATUS.CANCELLED, request.body.reason);
  dispatchService.cancelOfferTimeout(booking.id);
  if (booking.driverId) {
    emitDispatchOfferClosed(booking.driverId, {
      bookingId: booking.id,
      reason: 'CANCELLED',
      attempt: booking.dispatch?.attempt || 1
    });
  }
  void emitBookingEvent(booking, 'cancelled');
  return response.json(new ApiResponse({ booking }, 'Booking cancelled'));
};

export const updateSimulation = async (request, response) => {
  const booking = await bookingService.updateSimulationProgress(request.params.bookingId, request.user, request.body.currentRouteIndex);
  void emitBookingEvent(booking, 'simulation');
  return response.json(new ApiResponse({ booking }, 'Simulation progress saved'));
};

export default { createBooking, listBookings, getBooking, acceptBooking, rejectBooking, updateBookingStatus, cancelBooking, updateSimulation };
