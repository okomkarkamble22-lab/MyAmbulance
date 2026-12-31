import Feedback from '../models/Feedback.js';
import Booking from '../models/Booking.js';
import ApiError from '../utils/ApiError.js';

export const createFeedback = async (user, input) => {
  const booking = await Booking.findOne({ _id: input.bookingId, user: user._id });
  if (!booking) throw new ApiError(404, 'Completed booking not found');
  if (booking.status !== 'COMPLETED') throw new ApiError(409, 'Feedback is available after a completed trip');
  if (await Feedback.exists({ booking: booking._id })) throw new ApiError(409, 'Feedback has already been submitted for this trip');
  return Feedback.create({ user: user._id, booking: booking._id, rating: input.rating, comment: input.comment });
};

export const listFeedback = async (user) => Feedback.find({ user: user._id }).sort({ createdAt: -1 });
export default { createFeedback, listFeedback };
