import Hospital from '../models/Hospital.js';
import Ambulance from '../models/Ambulance.js';
import User, { USER_ROLES } from '../models/User.js';
import Booking from '../models/Booking.js';
import ApiError from '../utils/ApiError.js';
import {
  ACTIVE_BOOKING_STATUSES,
  AMBULANCE_AVAILABILITY_STATUS,
  HOSPITAL_APPROVAL_STATUS,
  HOSPITAL_APPROVAL_TRANSITIONS
} from '../utils/constants.js';

const publicFields = [
  '_id', 'name', 'description', 'address', 'city', 'state', 'postalCode',
  'contactPhone', 'publicEmail', 'latitude', 'longitude', 'services'
];
const managementFields = [...publicFields, 'approvalStatus', 'isActive', 'approvedAt', 'createdAt', 'updatedAt'];
const isAdmin = (user) => user?.role === USER_ROLES.ADMIN;
const isHospitalUser = (user) => user?.role === USER_ROLES.HOSPITAL;
const sameId = (left, right) => left && right && left.toString() === right.toString();
const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const toHospitalResponse = (hospital, management = false) => {
  const fields = management ? managementFields : publicFields;
  return Object.fromEntries(fields
    .filter((field) => hospital[field] !== undefined)
    .map((field) => [field === '_id' ? 'id' : field, hospital[field]]));
};

const loadHospital = async (hospitalId) => {
  const hospital = await Hospital.findById(hospitalId).select('+ownerUser');
  if (!hospital) throw new ApiError(404, 'Hospital not found');
  return hospital;
};

const assertOwnerOrAdmin = (hospital, user) => {
  if (isAdmin(user)) return;
  if (!isHospitalUser(user) || !sameId(hospital.ownerUser, user._id)) {
    throw new ApiError(403, 'You cannot manage this Hospital');
  }
};

const makeHospitalFleetUnavailable = async (hospitalId) => {
  await Ambulance.updateMany(
    { hospital: hospitalId },
    { $set: { availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE } }
  );
};

export const registerHospital = async (user, input) => {
  const admin = isAdmin(user);
  if (!admin && !isHospitalUser(user)) throw new ApiError(403, 'Insufficient permissions');
  if (!admin && Object.hasOwn(input, 'ownerUser')) throw new ApiError(403, 'Hospital owner is assigned from the authenticated User');
  const ownerUser = admin ? input.ownerUser : user._id;
  if (!ownerUser) throw new ApiError(400, 'ownerUser is required for ADMIN registration');
  const ownerExists = await User.exists({ _id: ownerUser, role: USER_ROLES.HOSPITAL });
  if (!ownerExists) throw new ApiError(400, 'ownerUser must reference an existing HOSPITAL User');
  if (await Hospital.exists({ ownerUser })) {
    throw new ApiError(409, 'This HOSPITAL User already owns a Hospital');
  }

  const hospital = new Hospital({
    name: input.name,
    ownerUser,
    description: input.description,
    address: input.address,
    city: input.city,
    state: input.state,
    postalCode: input.postalCode,
    contactPhone: input.contactPhone,
    publicEmail: input.publicEmail,
    latitude: input.latitude,
    longitude: input.longitude,
    services: input.services
    // approvalStatus and isActive use model defaults; registration never approves.
  });
  await hospital.save();
  return toHospitalResponse(hospital, true);
};

export const listHospitals = async (user, filters) => {
  const admin = isAdmin(user);
  const hospitalUser = isHospitalUser(user);
  if (!admin && !hospitalUser && (filters.approvalStatus !== undefined || filters.isActive !== undefined)) {
    throw new ApiError(403, 'Approval and active filters require an authorized Hospital account');
  }

  const page = Number(filters.page || 1);
  const limit = Number(filters.limit || 20);
  const criteria = {};
  if (filters.name) criteria.name = new RegExp(escapeRegex(filters.name), 'i');
  if (filters.city) criteria.city = new RegExp(`^${escapeRegex(filters.city)}$`, 'i');

  if (admin) {
    if (filters.approvalStatus) criteria.approvalStatus = filters.approvalStatus;
    if (filters.isActive !== undefined) criteria.isActive = filters.isActive;
  } else if (hospitalUser) {
    criteria.ownerUser = user._id;
    if (filters.approvalStatus) criteria.approvalStatus = filters.approvalStatus;
    if (filters.isActive !== undefined) criteria.isActive = filters.isActive;
  } else {
    criteria.approvalStatus = HOSPITAL_APPROVAL_STATUS.APPROVED;
    criteria.isActive = true;
  }

  if (filters.latitude !== undefined && filters.longitude !== undefined) {
    const latitudeRadians = filters.latitude * Math.PI / 180;
    const longitudeRadians = filters.longitude * Math.PI / 180;
    const pipeline = [
      { $match: criteria },
      { $addFields: { distanceKm: { $multiply: [6371, { $acos: { $max: [-1, { $min: [1, { $add: [
        { $multiply: [{ $sin: latitudeRadians }, { $sin: { $multiply: ['$latitude', Math.PI / 180] } }] },
        { $multiply: [{ $cos: latitudeRadians }, { $cos: { $multiply: ['$latitude', Math.PI / 180] } }, { $cos: { $subtract: [{ $multiply: ['$longitude', Math.PI / 180] }, longitudeRadians] } }] }
      ] }] }] } }] } } },
      { $sort: { distanceKm: 1, _id: 1 } },
      { $facet: { items: [{ $skip: (page - 1) * limit }, { $limit: limit }], count: [{ $count: 'total' }] } }
    ];
    const [result] = await Hospital.aggregate(pipeline);
    return {
      items: (result?.items || []).map((hospital) => ({ ...toHospitalResponse(hospital, admin || hospitalUser), distanceKm: Math.round(hospital.distanceKm * 10) / 10 })),
      page,
      limit,
      total: result?.count?.[0]?.total || 0
    };
  }

  const [items, total] = await Promise.all([
    Hospital.find(criteria).select(managementFields.join(' ')).sort({ name: 1, _id: 1 }).skip((page - 1) * limit).limit(limit),
    Hospital.countDocuments(criteria)
  ]);
  return {
    items: items.map((hospital) => toHospitalResponse(hospital, admin || hospitalUser)),
    page,
    limit,
    total
  };
};

export const getHospital = async (hospitalId, user) => {
  const hospital = await loadHospital(hospitalId);
  if (isAdmin(user)) return toHospitalResponse(hospital, true);
  if (isHospitalUser(user) && sameId(hospital.ownerUser, user._id)) return toHospitalResponse(hospital, true);
  if (hospital.approvalStatus !== HOSPITAL_APPROVAL_STATUS.APPROVED || !hospital.isActive) {
    throw new ApiError(404, 'Hospital not found');
  }
  return toHospitalResponse(hospital, false);
};

export const updateHospital = async (hospitalId, user, updates) => {
  const hospital = await loadHospital(hospitalId);
  assertOwnerOrAdmin(hospital, user);
  if (!Object.keys(updates).length) throw new ApiError(400, 'Provide at least one Hospital field to update');
  if (!isAdmin(user) && Object.hasOwn(updates, 'isActive')) throw new ApiError(403, 'Only ADMIN may change Hospital active status');

  const editableFields = [
    'name', 'description', 'address', 'city', 'state', 'postalCode', 'contactPhone',
    'publicEmail', 'latitude', 'longitude', 'services'
  ];
  if (isAdmin(user)) editableFields.push('isActive');
  const forbiddenFields = Object.keys(updates).filter((field) => !editableFields.includes(field));
  if (forbiddenFields.length) throw new ApiError(400, `Hospital fields cannot be updated here: ${forbiddenFields.join(', ')}`);

  if (isAdmin(user) && updates.isActive === false && hospital.isActive) {
    const hasActiveBooking = await Booking.exists({ destinationHospital: hospital._id, status: { $in: ACTIVE_BOOKING_STATUSES } });
    if (hasActiveBooking) throw new ApiError(409, 'Hospital cannot be deactivated while active Bookings reference it');
    await makeHospitalFleetUnavailable(hospital._id);
  }

  for (const field of editableFields) {
    if (Object.hasOwn(updates, field)) hospital[field] = updates[field];
  }
  await hospital.save();
  return toHospitalResponse(hospital, true);
};

export const updateHospitalApproval = async (hospitalId, nextStatus) => {
  const hospital = await loadHospital(hospitalId);
  const allowed = HOSPITAL_APPROVAL_TRANSITIONS[hospital.approvalStatus] || [];
  if (!allowed.includes(nextStatus)) {
    throw new ApiError(409, `Hospital approval cannot transition from ${hospital.approvalStatus} to ${nextStatus}`);
  }
  if (hospital.approvalStatus === HOSPITAL_APPROVAL_STATUS.APPROVED && nextStatus !== HOSPITAL_APPROVAL_STATUS.APPROVED) {
    const hasActiveBooking = await Booking.exists({ destinationHospital: hospital._id, status: { $in: ACTIVE_BOOKING_STATUSES } });
    if (hasActiveBooking) throw new ApiError(409, 'Hospital approval cannot be withdrawn while active Bookings reference it');
  }

  await makeHospitalFleetUnavailable(hospital._id);

  hospital.approvalStatus = nextStatus;
  if (nextStatus === HOSPITAL_APPROVAL_STATUS.APPROVED) hospital.approvedAt = new Date();
  await hospital.save();
  await User.updateOne(
    { _id: hospital.ownerUser, role: USER_ROLES.HOSPITAL },
    { $set: { isActive: nextStatus === HOSPITAL_APPROVAL_STATUS.APPROVED } }
  );
  return toHospitalResponse(hospital, true);
};

export default { registerHospital, listHospitals, getHospital, updateHospital, updateHospitalApproval };
