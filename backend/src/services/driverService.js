import Driver from '../models/Driver.js';
import Ambulance from '../models/Ambulance.js';
import Booking from '../models/Booking.js';
import Hospital from '../models/Hospital.js';
import { emitOfferForBooking, enrichBookingResponse, scheduleOfferTimeout, toBookingProjection } from './dispatchService.js';
import { ACTIVE_BOOKING_STATUSES, AMBULANCE_AVAILABILITY_STATUS, AMBULANCE_OPERATIONAL_STATUS, HOSPITAL_APPROVAL_STATUS } from '../utils/constants.js';
import User from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import Feedback from '../models/Feedback.js';

const toDriverResponse = (driver, performance = null) => ({
  id: driver._id.toString(),
  displayName: driver.displayName,
  profileImage: driver.profileImage,
  registrationStatus: driver.registrationStatus,
  rejectionReason: driver.rejectionReason,
  correctionRequest: driver.correctionRequest,
  dateOfBirth: driver.dateOfBirth,
  alternatePhone: driver.alternatePhone,
  residentialAddress: driver.residentialAddress,
  city: driver.city,
  state: driver.state,
  postalCode: driver.postalCode,
  identity: driver.identity,
  licence: driver.licence,
  vehicle: driver.vehicle,
  emergencyContact: driver.emergencyContact,
  documents: driver.documents,
  licenceVerificationStatus: driver.licenceVerificationStatus,
  experienceYears: driver.experienceYears,
  employmentStatus: driver.employmentStatus,
  assignedAmbulance: driver.assignedAmbulance ? {
    id: driver.assignedAmbulance._id.toString(),
    registrationNumber: driver.assignedAmbulance.registrationNumber,
    category: driver.assignedAmbulance.category,
    facilities: driver.assignedAmbulance.facilities,
    operationalStatus: driver.assignedAmbulance.operationalStatus,
    availabilityStatus: driver.assignedAmbulance.availabilityStatus,
    isActive: driver.assignedAmbulance.isActive
  } : null,
  performance
});

const getPerformance = async (driverId) => {
  const [totalTrips, completedTrips, cancelledTrips, rejectedRequests, ratings] = await Promise.all([
    Booking.countDocuments({ driver: driverId }),
    Booking.countDocuments({ driver: driverId, status: 'COMPLETED' }),
    Booking.countDocuments({ driver: driverId, status: 'CANCELLED' }),
    Booking.countDocuments({ 'dispatch.history': { $elemMatch: { driver: driverId, action: 'REJECTED' } } }),
    Feedback.aggregate([{ $lookup: { from: 'bookings', localField: 'booking', foreignField: '_id', as: 'booking' } }, { $unwind: '$booking' }, { $match: { 'booking.driver': driverId } }, { $group: { _id: null, average: { $avg: '$rating' }, count: { $sum: 1 } } }])
  ]);
  const rating = ratings[0] || { average: null, count: 0 };
  return { totalTrips, completedTrips, cancelledTrips, rejectedRequests, averageRating: rating.average ? Number(rating.average.toFixed(2)) : null, reviewCount: rating.count };
};

export const getDriverProfile = async (user) => {
  const driver = await Driver.findOne({ user: user._id })
    .select('+user +licenceVerificationStatus +assignedAmbulance')
    .populate({ path: 'assignedAmbulance', select: 'registrationNumber category facilities operationalStatus availabilityStatus isActive' });
  if (!driver) throw new ApiError(404, 'Driver profile not found');
  return toDriverResponse(driver, await getPerformance(driver._id));
};

export const updateDriverProfile = async (user, updates) => {
  const driver = await Driver.findOne({ user: user._id }).select('+user +licenceVerificationStatus +assignedAmbulance');
  if (!driver) throw new ApiError(404, 'Driver profile not found');
  for (const field of ['displayName', 'profileImage', 'experienceYears']) {
    if (Object.hasOwn(updates, field)) driver[field] = updates[field];
  }
  await driver.save();
  return getDriverProfile(user);
};

export const listDrivers = async () => {
  const drivers = await Driver.find().select('+user +licenceVerificationStatus +assignedAmbulance')
    .populate({ path: 'user', select: 'name email phone isActive isVerified' })
    .populate({ path: 'assignedAmbulance', select: 'registrationNumber category facilities operationalStatus availabilityStatus isActive' })
    .sort({ createdAt: -1 });
  return drivers.map((driver) => ({ ...toDriverResponse(driver), user: driver.user ? { id: driver.user._id.toString(), name: driver.user.name, email: driver.user.email, phone: driver.user.phone, isActive: driver.user.isActive, isVerified: driver.user.isVerified } : null }));
};

export const listAssignableDrivers = async (user) => {
  const criteria = { employmentStatus: 'ACTIVE', licenceVerificationStatus: 'VERIFIED' };
  if (user?.role === 'HOSPITAL') {
    const Hospital = (await import('../models/Hospital.js')).default;
    const Ambulance = (await import('../models/Ambulance.js')).default;
    const hospitals = await Hospital.find({ ownerUser: user._id }).select('_id');
    const ambulanceIds = await Ambulance.distinct('_id', { hospital: { $in: hospitals.map((item) => item._id) } });
    criteria.$or = [{ assignedAmbulance: { $exists: false } }, { assignedAmbulance: null }, { assignedAmbulance: { $in: ambulanceIds } }];
  }
  const drivers = await Driver.find(criteria).select('+user +licenceVerificationStatus +assignedAmbulance')
    .populate({ path: 'user', select: 'name email isActive isVerified' })
    .populate({ path: 'assignedAmbulance', select: 'registrationNumber' });
  return drivers.filter((driver) => driver.user?.isActive && driver.user?.isVerified).map((driver) => ({
    id: driver._id.toString(), displayName: driver.displayName, employmentStatus: driver.employmentStatus,
    licenceVerificationStatus: driver.licenceVerificationStatus,
    assignedAmbulance: driver.assignedAmbulance ? { id: driver.assignedAmbulance._id.toString(), registrationNumber: driver.assignedAmbulance.registrationNumber } : null
  }));
};

export const updateDriverVerification = async (driverId, updates) => {
  const driver = await Driver.findById(driverId).select('+user +licenceVerificationStatus +assignedAmbulance');
  if (!driver) throw new ApiError(404, 'Driver profile not found');
  if (updates.licenceVerificationStatus) driver.licenceVerificationStatus = updates.licenceVerificationStatus;
  if (updates.employmentStatus) driver.employmentStatus = updates.employmentStatus;
  if (updates.registrationStatus) driver.registrationStatus = updates.registrationStatus;
  if (updates.rejectionReason !== undefined) driver.rejectionReason = updates.rejectionReason;
  if (updates.correctionRequest !== undefined) driver.correctionRequest = updates.correctionRequest;
  if (updates.registrationStatus === 'APPROVED') {
    driver.licenceVerificationStatus = 'VERIFIED';
    driver.employmentStatus = 'ACTIVE';
  }
  if (updates.registrationStatus === 'REJECTED') driver.employmentStatus = 'INACTIVE';
  if (!updates.registrationStatus && updates.licenceVerificationStatus === 'VERIFIED' && updates.employmentStatus === 'ACTIVE') driver.registrationStatus = 'APPROVED';
  await driver.save();
  const approved = driver.registrationStatus === 'APPROVED' && driver.licenceVerificationStatus === 'VERIFIED' && driver.employmentStatus === 'ACTIVE';
  await User.updateOne({ _id: driver.user, role: 'DRIVER' }, { $set: { isActive: approved, isVerified: true } });

  if (approved) {
    await makeAssignedAmbulanceAvailable(driver);
    await resendPendingOffers(driver._id);
  } else if (driver.assignedAmbulance) {
    await Ambulance.updateOne(
      { _id: driver.assignedAmbulance, assignedDriver: driver._id },
      { $set: { availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE } }
    );
  }

  return getDriverProfile(await User.findById(driver.user));
};

const makeAssignedAmbulanceAvailable = async (driver) => {
  if (!driver.assignedAmbulance) return;
  const ambulance = await Ambulance.findOne({ _id: driver.assignedAmbulance, assignedDriver: driver._id }).select('hospital isActive operationalStatus availabilityStatus');
  if (!ambulance || !ambulance.isActive || ambulance.operationalStatus !== AMBULANCE_OPERATIONAL_STATUS.READY) return;

  const hospital = await Hospital.findOne({
    _id: ambulance.hospital,
    isActive: true,
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  }).select('_id');
  if (!hospital || await Booking.exists({ ambulance: ambulance._id, status: { $in: ACTIVE_BOOKING_STATUSES } })) return;

  await Ambulance.updateOne(
    { _id: ambulance._id, assignedDriver: driver._id },
    { $set: { availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE } }
  );
};

const resendPendingOffers = async (driverId) => {
  const pendingBookings = await Booking.find({
    driver: driverId,
    status: 'PENDING',
    'dispatch.state': 'OFFERING'
  }).limit(25);

  for (const booking of pendingBookings) {
    const enriched = await enrichBookingResponse(toBookingProjection(booking));
    await emitOfferForBooking(enriched);
    if (booking.dispatch?.expiresAt && new Date(booking.dispatch.expiresAt).getTime() > Date.now()) {
      scheduleOfferTimeout(booking._id, booking.dispatch.attempt || 1, booking.dispatch.expiresAt);
    }
  }
};

export default { getDriverProfile, updateDriverProfile, listDrivers, listAssignableDrivers, updateDriverVerification };
