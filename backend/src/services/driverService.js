import Driver from '../models/Driver.js';
import User from '../models/User.js';
import Ambulance from '../models/Ambulance.js';
import ApiError from '../utils/ApiError.js';

const toDriverResponse = (driver) => ({
  id: driver._id.toString(),
  displayName: driver.displayName,
  profileImage: driver.profileImage,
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
  } : null
});

export const getDriverProfile = async (user) => {
  const driver = await Driver.findOne({ user: user._id })
    .select('+user +licenceVerificationStatus +assignedAmbulance')
    .populate({ path: 'assignedAmbulance', select: 'registrationNumber category facilities operationalStatus availabilityStatus isActive' });
  if (!driver) throw new ApiError(404, 'Driver profile not found');
  return toDriverResponse(driver);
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
  await driver.save();
  const approved = driver.licenceVerificationStatus === 'VERIFIED' && driver.employmentStatus === 'ACTIVE';
  await User.updateOne({ _id: driver.user, role: 'DRIVER' }, { $set: { isActive: approved, isVerified: true } });
  return getDriverProfile(await User.findById(driver.user));
};

export default { getDriverProfile, updateDriverProfile, listDrivers, listAssignableDrivers, updateDriverVerification };
