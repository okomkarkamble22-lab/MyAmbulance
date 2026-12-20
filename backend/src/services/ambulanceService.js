import mongoose from 'mongoose';
import Ambulance from '../models/Ambulance.js';
import Booking from '../models/Booking.js';
import Driver from '../models/Driver.js';
import Location from '../models/Location.js';
import Hospital from '../models/Hospital.js';
import User, { USER_ROLES } from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import {
  ACTIVE_BOOKING_STATUSES,
  AMBULANCE_AVAILABILITY_STATUS,
  AMBULANCE_AVAILABILITY_TRANSITIONS,
  AMBULANCE_OPERATIONAL_STATUS,
  AMBULANCE_OPERATIONAL_TRANSITIONS,
  DRIVER_EMPLOYMENT_STATUS,
  DRIVER_LICENCE_STATUS,
  HOSPITAL_APPROVAL_STATUS
} from '../utils/constants.js';

const publicHospitalFields = 'name city state postalCode contactPhone publicEmail latitude longitude services';
export const LOCATION_FRESHNESS_MS = 5 * 60 * 1000;
const isAdmin = (user) => user?.role === USER_ROLES.ADMIN;
const isHospitalUser = (user) => user?.role === USER_ROLES.HOSPITAL;
const sameId = (left, right) => left && right && left.toString() === right.toString();
const idOf = (value) => value?._id || value;
const isTransactionUnavailable = (error) => error?.code === 20
  || /Transaction numbers are only allowed on a replica set member or mongos|transactions? (?:are )?not supported/i.test(error?.message || '');

const withTransaction = async (work) => {
  let session;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => { result = await work(session); });
    return result;
  } catch (error) {
    if (isTransactionUnavailable(error)) {
      throw new ApiError(503, 'Driver assignments require MongoDB transaction support; configure a replica set or sharded cluster');
    }
    throw error;
  } finally {
    if (session) await session.endSession();
  }
};

const toPublicHospital = (hospital) => {
  if (!hospital) return null;
  return Object.fromEntries(['_id', 'name', 'city', 'state', 'postalCode', 'contactPhone', 'publicEmail', 'latitude', 'longitude', 'services']
    .filter((field) => hospital[field] !== undefined)
    .map((field) => [field === '_id' ? 'id' : field, hospital[field]]));
};

export const toAmbulanceResponse = (ambulance, management = false) => {
  const id = ambulance._id?.toString?.() || ambulance._id;
  if (!management) {
    return {
      id,
      category: ambulance.category,
      facilities: ambulance.facilities,
      description: ambulance.description,
      hospital: toPublicHospital(ambulance.hospital)
    };
  }
  return {
    id,
    registrationNumber: ambulance.registrationNumber,
    hospitalId: idOf(ambulance.hospital)?.toString?.() || idOf(ambulance.hospital),
    assignedDriverId: idOf(ambulance.assignedDriver)?.toString?.() || idOf(ambulance.assignedDriver) || null,
    category: ambulance.category,
    facilities: ambulance.facilities,
    operationalStatus: ambulance.operationalStatus,
    availabilityStatus: ambulance.availabilityStatus,
    isActive: ambulance.isActive,
    description: ambulance.description,
    createdAt: ambulance.createdAt,
    updatedAt: ambulance.updatedAt
  };
};

const getHospital = async (hospitalId, session) => {
  const query = Hospital.findById(hospitalId).select('+ownerUser');
  if (session) query.session(session);
  const hospital = await query;
  if (!hospital) throw new ApiError(404, 'Hospital not found');
  return hospital;
};

const assertHospitalAccess = (hospital, user) => {
  if (isAdmin(user)) return;
  if (!isHospitalUser(user) || !sameId(hospital.ownerUser, user._id)) {
    throw new ApiError(403, 'You cannot manage ambulances for this Hospital');
  }
};

const loadAmbulance = async (ambulanceId, session) => {
  const query = Ambulance.findById(ambulanceId);
  if (session) query.session(session);
  const ambulance = await query;
  if (!ambulance) throw new ApiError(404, 'Ambulance not found');
  return ambulance;
};

const assertAmbulanceAccess = async (ambulance, user, session) => {
  if (isAdmin(user)) return;
  if (!isHospitalUser(user)) throw new ApiError(403, 'Insufficient permissions');
  const hospital = await getHospital(ambulance.hospital, session);
  assertHospitalAccess(hospital, user);
};

const assertDriverEligible = async (driverId, ambulanceId, session) => {
  const driverQuery = Driver.findById(driverId).select('+user +licenceVerificationStatus +assignedAmbulance');
  if (session) driverQuery.session(session);
  const driver = await driverQuery;
  if (!driver) throw new ApiError(404, 'Driver profile not found');
  if (driver.employmentStatus !== DRIVER_EMPLOYMENT_STATUS.ACTIVE
    || driver.licenceVerificationStatus !== DRIVER_LICENCE_STATUS.VERIFIED) {
    throw new ApiError(409, 'Driver must be active with a verified licence');
  }
  if (driver.assignedAmbulance && !sameId(driver.assignedAmbulance, ambulanceId)) {
    throw new ApiError(409, 'Driver is already assigned to another Ambulance');
  }
  const userQuery = User.findById(driver.user).select('isActive');
  if (session) userQuery.session(session);
  const driverUser = await userQuery;
  if (!driverUser?.isActive) throw new ApiError(409, 'Driver User account is not active');
  return driver;
};

const hasActiveBooking = (ambulanceId, session) => {
  const query = Booking.exists({
    $or: [
      { activeAmbulance: ambulanceId },
      { ambulance: ambulanceId, status: { $in: ACTIVE_BOOKING_STATUSES } }
    ]
  });
  if (session) query.session(session);
  return query;
};

const hospitalIdsForOwner = async (userId) => Hospital.distinct('_id', { ownerUser: userId });

const assertPublicAvailability = async (ambulance, session) => {
  if (!ambulance.isActive || ambulance.operationalStatus !== AMBULANCE_OPERATIONAL_STATUS.READY) {
    throw new ApiError(409, 'Only active, READY ambulances may be made bookable');
  }
  const hospital = await getHospital(ambulance.hospital, session);
  if (!hospital.isActive || hospital.approvalStatus !== HOSPITAL_APPROVAL_STATUS.APPROVED) {
    throw new ApiError(409, 'The operator Hospital must be active and approved before the Ambulance is bookable');
  }
  if (!ambulance.assignedDriver) throw new ApiError(409, 'A verified active Driver must be assigned before the Ambulance is bookable');
  await assertDriverEligible(ambulance.assignedDriver, ambulance._id, session);
};

const assignDriver = async (ambulance, nextDriverId, session) => {
  const previousDriverId = idOf(ambulance.assignedDriver);
  const normalizedNextId = nextDriverId || undefined;
  if (sameId(previousDriverId, normalizedNextId)) {
    if (normalizedNextId) {
      const existing = await assertDriverEligible(normalizedNextId, ambulance._id, session);
      if (!sameId(existing.assignedAmbulance, ambulance._id)) {
        const linked = await Driver.findOneAndUpdate(
          { _id: normalizedNextId, $or: [{ assignedAmbulance: { $exists: false } }, { assignedAmbulance: null }] },
          { $set: { assignedAmbulance: ambulance._id } },
          { new: true, session, runValidators: true }
        );
        if (!linked) throw new ApiError(409, 'Driver and Ambulance assignment records are inconsistent');
      }
    }
    return;
  }

  if (previousDriverId) {
    const released = await Driver.findOneAndUpdate(
      { _id: previousDriverId, assignedAmbulance: ambulance._id },
      { $unset: { assignedAmbulance: 1 } },
      { new: true, session }
    );
    if (!released) throw new ApiError(409, 'Driver and Ambulance assignment records are inconsistent');
  }

  if (normalizedNextId) {
    await assertDriverEligible(normalizedNextId, ambulance._id, session);
    const assigned = await Driver.findOneAndUpdate(
      {
        _id: normalizedNextId,
        employmentStatus: DRIVER_EMPLOYMENT_STATUS.ACTIVE,
        licenceVerificationStatus: DRIVER_LICENCE_STATUS.VERIFIED,
        $or: [{ assignedAmbulance: { $exists: false } }, { assignedAmbulance: null }, { assignedAmbulance: ambulance._id }]
      },
      { $set: { assignedAmbulance: ambulance._id } },
      { new: true, session, runValidators: true }
    );
    if (!assigned) throw new ApiError(409, 'Driver is no longer eligible for this assignment');
  }

  ambulance.assignedDriver = normalizedNextId;
};

export const registerAmbulance = async (user, input) => {
  if (!isAdmin(user) && !isHospitalUser(user)) throw new ApiError(403, 'Insufficient permissions');
  const hospital = await getHospital(input.hospitalId);
  assertHospitalAccess(hospital, user);

  const ambulanceFields = {
    registrationNumber: input.registrationNumber,
    hospital: hospital._id,
    category: input.category,
    facilities: input.facilities || [],
    description: input.description
    // Inventory defaults to OUT_OF_SERVICE, UNAVAILABLE, and inactive.
  };

  if (!input.assignedDriver) {
    const ambulance = await Ambulance.create(ambulanceFields);
    return toAmbulanceResponse(ambulance, true);
  }

  const ambulance = await withTransaction(async (session) => {
    const created = new Ambulance({ ...ambulanceFields, assignedDriver: input.assignedDriver });
    await assertDriverEligible(input.assignedDriver, created._id, session);
    const assigned = await Driver.findOneAndUpdate(
      {
        _id: input.assignedDriver,
        employmentStatus: DRIVER_EMPLOYMENT_STATUS.ACTIVE,
        licenceVerificationStatus: DRIVER_LICENCE_STATUS.VERIFIED,
        $or: [{ assignedAmbulance: { $exists: false } }, { assignedAmbulance: null }]
      },
      { $set: { assignedAmbulance: created._id } },
      { new: true, session, runValidators: true }
    );
    if (!assigned) throw new ApiError(409, 'Driver is already assigned or no longer eligible');
    await created.save({ session });
    return created;
  });
  return toAmbulanceResponse(ambulance, true);
};

export const listAmbulances = async (user, filters) => {
  const admin = isAdmin(user);
  const hospitalUser = isHospitalUser(user);
  if (!admin && !hospitalUser && (filters.operationalStatus !== undefined || filters.availabilityStatus !== undefined || filters.isActive !== undefined)) {
    throw new ApiError(403, 'Operational, availability, and active filters require an authorized account');
  }

  const page = Number(filters.page || 1);
  const limit = Number(filters.limit || 20);
  const criteria = {};
  if (filters.category) criteria.category = filters.category;
  if (filters.facility) criteria.facilities = { $all: Array.isArray(filters.facility) ? filters.facility : [filters.facility] };

  if (admin) {
    if (filters.hospitalId) criteria.hospital = filters.hospitalId;
    if (filters.operationalStatus) criteria.operationalStatus = filters.operationalStatus;
    if (filters.availabilityStatus) criteria.availabilityStatus = filters.availabilityStatus;
    if (filters.isActive !== undefined) criteria.isActive = filters.isActive;
  } else if (hospitalUser) {
    const ownedHospitalIds = await hospitalIdsForOwner(user._id);
    if (filters.hospitalId && !ownedHospitalIds.some((id) => sameId(id, filters.hospitalId))) {
      throw new ApiError(403, 'You cannot view inventory for this Hospital');
    }
    criteria.hospital = filters.hospitalId || { $in: ownedHospitalIds };
    if (filters.operationalStatus) criteria.operationalStatus = filters.operationalStatus;
    if (filters.availabilityStatus) criteria.availabilityStatus = filters.availabilityStatus;
    if (filters.isActive !== undefined) criteria.isActive = filters.isActive;
  } else {
    const approvedHospitals = await Hospital.distinct('_id', {
      approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED,
      isActive: true
    });
    criteria.hospital = { $in: filters.hospitalId ? approvedHospitals.filter((id) => sameId(id, filters.hospitalId)) : approvedHospitals };
    criteria.isActive = true;
    criteria.operationalStatus = AMBULANCE_OPERATIONAL_STATUS.READY;
    criteria.availabilityStatus = AMBULANCE_AVAILABILITY_STATUS.AVAILABLE;
    criteria.assignedDriver = { $exists: true };
  }

  const [items, total] = await Promise.all([
    Ambulance.find(criteria).sort({ category: 1, _id: 1 }).skip((page - 1) * limit).limit(limit)
      .populate({ path: 'hospital', select: publicHospitalFields }),
    Ambulance.countDocuments(criteria)
  ]);
  return {
    items: items.map((ambulance) => toAmbulanceResponse(ambulance, admin || hospitalUser)),
    page,
    limit,
    total
  };
};

export const searchNearbyAmbulances = async (filters) => {
  const page = Number(filters.page || 1);
  const limit = Number(filters.limit || 20);
  const now = filters.now ? new Date(filters.now) : new Date();
  const freshSince = new Date(now.getTime() - LOCATION_FRESHNESS_MS);
  const requiredFacilities = filters.facility ? (Array.isArray(filters.facility) ? filters.facility : [filters.facility]) : [];
  const availabilityCriteria = {
    isActive: true,
    operationalStatus: AMBULANCE_OPERATIONAL_STATUS.READY,
    availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE,
    ...(filters.category ? { category: filters.category } : {}),
    ...(requiredFacilities.length ? { facilities: { $all: requiredFacilities } } : {})
  };
  const hospitalMatch = {
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED,
    isActive: true,
    ...(filters.hospitalId ? { _id: new mongoose.Types.ObjectId(filters.hospitalId) } : {})
  };
  const latitudeRadians = filters.latitude * Math.PI / 180;
  const longitudeRadians = filters.longitude * Math.PI / 180;
  const ambulanceLatitudeRadians = { $multiply: [{ $arrayElemAt: ['$latestLocation.location.coordinates', 1] }, Math.PI / 180] };
  const ambulanceLongitudeRadians = { $multiply: [{ $arrayElemAt: ['$latestLocation.location.coordinates', 0] }, Math.PI / 180] };
  const distanceRadians = {
    $acos: { $max: [-1, { $min: [1, { $add: [
      { $multiply: [{ $sin: latitudeRadians }, { $sin: ambulanceLatitudeRadians }] },
      { $multiply: [{ $cos: latitudeRadians }, { $cos: ambulanceLatitudeRadians }, { $cos: { $subtract: [ambulanceLongitudeRadians, longitudeRadians] } }] }
    ] }] }] }
  };
  const pipeline = [
    { $match: availabilityCriteria },
    { $lookup: { from: 'hospitals', localField: 'hospital', foreignField: '_id', as: 'hospital', pipeline: [{ $match: hospitalMatch }, { $project: { name: 1, city: 1, state: 1, postalCode: 1, contactPhone: 1, publicEmail: 1, latitude: 1, longitude: 1, services: 1 } }] } },
    { $unwind: '$hospital' },
    { $lookup: { from: 'locations', let: { ambulanceId: '$_id' }, pipeline: [
      { $match: { $expr: { $and: [{ $eq: ['$ambulance', '$$ambulanceId'] }, { $gte: ['$recordedAt', freshSince] }, { $lte: ['$recordedAt', now] }] } } },
      { $sort: { recordedAt: -1, _id: -1 } }, { $limit: 1 }, { $project: { _id: 0, location: 1, recordedAt: 1 } }
    ], as: 'latestLocation' } },
    { $unwind: '$latestLocation' },
    { $addFields: { distanceKm: { $multiply: [6371, distanceRadians] } } },
    { $match: { $expr: { $lte: ['$distanceKm', filters.radiusKm] } } },
    { $sort: { distanceKm: 1, _id: 1 } },
    { $facet: { items: [{ $skip: (page - 1) * limit }, { $limit: limit }], count: [{ $count: 'total' }] } }
  ];
  const [result] = await Ambulance.aggregate(pipeline);
  const items = (result?.items || []).map((ambulance) => ({
    id: ambulance._id.toString(),
    category: ambulance.category,
    facilities: ambulance.facilities,
    distanceKm: Math.round(ambulance.distanceKm * 10) / 10,
    location: {
      latitude: ambulance.latestLocation.location.coordinates[1],
      longitude: ambulance.latestLocation.location.coordinates[0],
      recordedAt: ambulance.latestLocation.recordedAt
    },
    hospital: toPublicHospital(ambulance.hospital)
  }));
  return { items, page, limit, total: result?.count?.[0]?.total || 0, locationFreshnessSeconds: LOCATION_FRESHNESS_MS / 1000 };
};

export const getAmbulance = async (ambulanceId, user) => {
  if (isAdmin(user)) {
    const ambulance = await Ambulance.findById(ambulanceId);
    if (!ambulance) throw new ApiError(404, 'Ambulance not found');
    return toAmbulanceResponse(ambulance, true);
  }

  if (isHospitalUser(user)) {
    const ambulance = await loadAmbulance(ambulanceId);
    await assertAmbulanceAccess(ambulance, user);
    return toAmbulanceResponse(ambulance, true);
  }

  const ambulance = await Ambulance.findOne({
    _id: ambulanceId,
    isActive: true,
    operationalStatus: AMBULANCE_OPERATIONAL_STATUS.READY,
    availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE,
    assignedDriver: { $exists: true }
  }).populate({
    path: 'hospital',
    match: { isActive: true, approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED },
    select: publicHospitalFields
  });
  if (!ambulance?.hospital) throw new ApiError(404, 'Ambulance not found');
  return toAmbulanceResponse(ambulance, false);
};

export const updateAmbulance = async (ambulanceId, user, updates) => {
  if (!isAdmin(user) && !isHospitalUser(user)) throw new ApiError(403, 'Insufficient permissions');
  if (!Object.keys(updates).length) throw new ApiError(400, 'Provide at least one Ambulance field to update');
  if (Object.hasOwn(updates, 'hospitalId') && !isAdmin(user)) {
    throw new ApiError(403, 'Only ADMIN may change an Ambulance operator Hospital');
  }

  const applyUpdates = async (session) => {
    const ambulance = await loadAmbulance(ambulanceId, session);
    await assertAmbulanceAccess(ambulance, user, session);
    if (await hasActiveBooking(ambulance._id, session)) {
      throw new ApiError(409, 'Ambulance inventory cannot change while an active Booking reserves it');
    }

    if (updates.hospitalId) {
      const nextHospital = await getHospital(updates.hospitalId, session);
      assertHospitalAccess(nextHospital, user);
      ambulance.hospital = nextHospital._id;
      ambulance.availabilityStatus = AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE;
    }
    for (const field of ['registrationNumber', 'category', 'facilities', 'description']) {
      if (Object.hasOwn(updates, field)) ambulance[field] = updates[field];
    }
    return ambulance;
  };

  let ambulance;
  if (Object.hasOwn(updates, 'assignedDriver')) {
    ambulance = await withTransaction(async (session) => {
      const document = await applyUpdates(session);
      await assignDriver(document, updates.assignedDriver, session);
      await document.save({ session });
      return document;
    });
  } else {
    ambulance = await applyUpdates();
    await ambulance.save();
  }
  return toAmbulanceResponse(ambulance, true);
};

export const updateOperationalStatus = async (ambulanceId, user, nextStatus) => {
  if (!isAdmin(user) && !isHospitalUser(user)) throw new ApiError(403, 'Insufficient permissions');
  const ambulance = await loadAmbulance(ambulanceId);
  await assertAmbulanceAccess(ambulance, user);
  if (nextStatus !== ambulance.operationalStatus
    && !AMBULANCE_OPERATIONAL_TRANSITIONS[ambulance.operationalStatus]?.includes(nextStatus)) {
    throw new ApiError(409, `Operational status cannot transition from ${ambulance.operationalStatus} to ${nextStatus}`);
  }
  if (nextStatus !== ambulance.operationalStatus && await hasActiveBooking(ambulance._id)) {
    throw new ApiError(409, 'Operational status cannot change while an active Booking reserves this Ambulance');
  }

  ambulance.operationalStatus = nextStatus;
  if (nextStatus !== AMBULANCE_OPERATIONAL_STATUS.READY) {
    ambulance.availabilityStatus = AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE;
  }
  await ambulance.save();
  return toAmbulanceResponse(ambulance, true);
};

export const updateAvailability = async (ambulanceId, user, nextStatus) => {
  const ambulance = await loadAmbulance(ambulanceId);
  let assignedDriverUser = false;
  if (user.role === USER_ROLES.DRIVER) {
    const driver = await Driver.findOne({ user: user._id });
    assignedDriverUser = Boolean(driver && sameId(driver._id, ambulance.assignedDriver));
    if (!assignedDriverUser) throw new ApiError(403, 'Only the assigned Driver may update this Ambulance availability');
  } else {
    await assertAmbulanceAccess(ambulance, user);
  }

  if (nextStatus === AMBULANCE_AVAILABILITY_STATUS.RESERVED) {
    throw new ApiError(409, 'RESERVED availability is managed by Booking assignment');
  }
  if (nextStatus !== ambulance.availabilityStatus
    && !AMBULANCE_AVAILABILITY_TRANSITIONS[ambulance.availabilityStatus]?.includes(nextStatus)) {
    throw new ApiError(409, `Availability cannot transition from ${ambulance.availabilityStatus} to ${nextStatus}`);
  }

  const hasReservation = await hasActiveBooking(ambulance._id);
  if (hasReservation && nextStatus !== ambulance.availabilityStatus) {
    throw new ApiError(409, 'Availability cannot change while an active Booking reserves this Ambulance');
  }
  if (nextStatus === AMBULANCE_AVAILABILITY_STATUS.AVAILABLE) {
    await assertPublicAvailability(ambulance);
  }
  ambulance.availabilityStatus = nextStatus;
  await ambulance.save();
  return toAmbulanceResponse(ambulance, !assignedDriverUser);
};

export const deactivateAmbulance = async (ambulanceId, user) => {
  if (!isAdmin(user) && !isHospitalUser(user)) throw new ApiError(403, 'Insufficient permissions');
  const ambulance = await loadAmbulance(ambulanceId);
  await assertAmbulanceAccess(ambulance, user);
  if (await hasActiveBooking(ambulance._id)) {
    throw new ApiError(409, 'Ambulance cannot be deactivated while an active Booking reserves it');
  }
  ambulance.isActive = false;
  ambulance.availabilityStatus = AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE;
  await ambulance.save();
  return toAmbulanceResponse(ambulance, true);
};

export default {
  registerAmbulance,
  listAmbulances,
  searchNearbyAmbulances,
  getAmbulance,
  updateAmbulance,
  updateOperationalStatus,
  updateAvailability,
  deactivateAmbulance
};
