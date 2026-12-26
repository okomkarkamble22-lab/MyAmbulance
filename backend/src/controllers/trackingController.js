import trackingService from '../services/trackingService.js';
import ApiResponse from '../utils/ApiResponse.js';
import { emitLocationEvent } from '../sockets/realtimeEvents.js';

export const getBookingLocation = async (request, response) => response.json(new ApiResponse(await trackingService.getBookingLocation(request.params.bookingId, request.user)));

export const recordLocation = async (request, response) => {
  const result = await trackingService.recordLocation(request.user, request.body);
  if (request.body.bookingId) {
    emitLocationEvent({
      ...result.location,
      bookingId: request.body.bookingId.toString()
    });
  }
  return response.status(201).json(new ApiResponse(result, 'Location recorded'));
};

export default { getBookingLocation, recordLocation };
