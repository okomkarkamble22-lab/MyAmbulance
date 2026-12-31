import Notification from '../models/Notification.js';
import User from '../models/User.js';

export const listNotifications = async (user, { page = 1, limit = 30 } = {}) => {
  const safeLimit = Math.min(Number(limit) || 30, 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const [items, total, unread] = await Promise.all([
    Notification.find({ user: user._id }).sort({ createdAt: -1 }).skip((safePage - 1) * safeLimit).limit(safeLimit),
    Notification.countDocuments({ user: user._id }),
    Notification.countDocuments({ user: user._id, readAt: { $exists: false } })
  ]);
  return { items, page: safePage, limit: safeLimit, total, unread };
};

export const markRead = async (user, notificationId) => {
  const notification = await Notification.findOneAndUpdate(
    { _id: notificationId, user: user._id },
    { $set: { readAt: new Date() } },
    { new: true }
  );
  if (!notification) throw Object.assign(new Error('Notification not found'), { statusCode: 404 });
  return notification;
};

export const notifyBookingEvent = async (booking, event, message) => {
  const targets = new Map();
  const add = (userId, title) => { if (userId) targets.set(userId.toString(), { user: userId, title }); };
  add(booking.user, 'Booking update');
  if (booking.driverUser) add(booking.driverUser, 'Trip update');
  if (booking.hospitalOwner) add(booking.hospitalOwner, 'Hospital booking update');
  const admins = await User.find({ role: 'ADMIN', isActive: true }).select('_id').lean();
  admins.forEach((admin) => add(admin._id, 'Dispatch update'));
  if (!targets.size) return;
  await Notification.insertMany([...targets.values()].map((target) => ({
    ...target,
    booking: booking.id,
    type: `BOOKING_${event.toUpperCase()}`,
    message,
    dedupeKey: `${target.user.toString()}:${event}:${booking.id}`
  })), { ordered: false }).catch((error) => { if (error?.code !== 11000) throw error; });
};

export default { listNotifications, markRead, notifyBookingEvent };
