import User from '../models/User.js';
import Driver from '../models/Driver.js';
import Hospital from '../models/Hospital.js';
import Ambulance from '../models/Ambulance.js';
import Booking from '../models/Booking.js';
import driverService from './driverService.js';
import ApiError from '../utils/ApiError.js';

export const getOverview = async () => {
  const [users, drivers, hospitals, ambulances, bookings, activeBookings, completedBookings, cancelledBookings] = await Promise.all([
    User.countDocuments(), Driver.countDocuments(), Hospital.countDocuments(), Ambulance.countDocuments(), Booking.countDocuments(),
    Booking.countDocuments({ status: { $in: ['PENDING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS'] } }),
    Booking.countDocuments({ status: 'COMPLETED' }), Booking.countDocuments({ status: 'CANCELLED' })
  ]);
  return { users, drivers, hospitals, ambulances, bookings, activeBookings, completedBookings, cancelledBookings };
};

export const listUsers = async ({ page = 1, limit = 50 } = {}) => {
  const safeLimit = Math.min(Number(limit) || 50, 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const [items, total] = await Promise.all([
    User.find().select('name email phone role isActive isVerified createdAt updatedAt').sort({ createdAt: -1 }).skip((safePage - 1) * safeLimit).limit(safeLimit),
    User.countDocuments()
  ]);
  return { items, page: safePage, limit: safeLimit, total };
};

export const listDrivers = () => driverService.listDrivers();

export const updateDriverVerification = async (driverId, updates) => {
  const allowed = ['licenceVerificationStatus', 'employmentStatus'];
  if (!Object.keys(updates).some((key) => allowed.includes(key))) throw new ApiError(400, 'Provide a driver verification field');
  return driverService.updateDriverVerification(driverId, updates);
};

export default { getOverview, listUsers, listDrivers, updateDriverVerification };
