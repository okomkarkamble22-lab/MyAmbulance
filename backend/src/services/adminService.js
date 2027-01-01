import User from '../models/User.js';
import Driver from '../models/Driver.js';
import Hospital from '../models/Hospital.js';
import Ambulance from '../models/Ambulance.js';
import Booking from '../models/Booking.js';
import driverService from './driverService.js';
import ApiError from '../utils/ApiError.js';

export const getOverview = async () => {
  const [users, drivers, hospitals, ambulances, bookings, activeBookings, pendingBookings, completedBookings, cancelledBookings, onlineDrivers, pendingDriverVerifications, pendingHospitalApprovals] = await Promise.all([
    User.countDocuments(), Driver.countDocuments(), Hospital.countDocuments(), Ambulance.countDocuments(), Booking.countDocuments(),
    Booking.countDocuments({ status: { $in: ['PENDING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS'] } }),
    Booking.countDocuments({ status: 'PENDING' }),
    Booking.countDocuments({ status: 'COMPLETED' }), Booking.countDocuments({ status: 'CANCELLED' })
    ,Ambulance.countDocuments({ availabilityStatus: 'AVAILABLE', assignedDriver: { $exists: true, $ne: null } })
    ,Driver.countDocuments({ $or: [{ registrationStatus: 'PENDING' }, { registrationStatus: { $exists: false }, licenceVerificationStatus: 'PENDING' }] })
    ,Hospital.countDocuments({ approvalStatus: 'PENDING' })
  ]);
  return { users, drivers, hospitals, ambulances, bookings, activeBookings, pendingBookings, completedBookings, cancelledBookings, onlineDrivers, pendingDriverVerifications, pendingHospitalApprovals };
};

export const listUsers = async ({ page = 1, limit = 50 } = {}) => {
  const safeLimit = Math.min(Number(limit) || 50, 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const [items, total] = await Promise.all([
    User.find().select('name email phone role isActive isVerified createdAt updatedAt').sort({ createdAt: -1 }).skip((safePage - 1) * safeLimit).limit(safeLimit),
    User.countDocuments()
  ]);
  return { items: items.map((user) => ({ id: user._id.toString(), name: user.name, email: user.email, phone: user.phone, role: user.role, isActive: user.isActive, isVerified: user.isVerified, createdAt: user.createdAt, updatedAt: user.updatedAt })), page: safePage, limit: safeLimit, total };
};

export const listDrivers = () => driverService.listDrivers();

export const updateDriverVerification = async (driverId, updates) => {
  const allowed = ['licenceVerificationStatus', 'employmentStatus', 'registrationStatus', 'rejectionReason', 'correctionRequest'];
  if (!Object.keys(updates).some((key) => allowed.includes(key))) throw new ApiError(400, 'Provide a driver verification field');
  if (updates.registrationStatus === 'REJECTED' && !String(updates.rejectionReason || '').trim()) throw new ApiError(400, 'A rejection reason is required');
  return driverService.updateDriverVerification(driverId, updates);
};

export const updateUserStatus = async (userId, updates) => {
  const user = await User.findById(userId).select('name email phone role isActive isVerified createdAt updatedAt');
  if (!user) throw new ApiError(404, 'User not found');
  if (user.role === 'ADMIN' && updates.isActive === false) throw new ApiError(403, 'Admin accounts cannot be deactivated here');
  if (updates.isActive !== undefined) user.isActive = updates.isActive;
  if (updates.isVerified !== undefined) user.isVerified = updates.isVerified;
  await user.save();
  return user;
};

export default { getOverview, listUsers, listDrivers, updateDriverVerification, updateUserStatus };
