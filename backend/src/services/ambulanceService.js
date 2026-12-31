import mongoose from 'mongoose';
import Ambulance from '../models/Ambulance.js';
import Booking from '../models/Booking.js';
import Driver from '../models/Driver.js';
import Hospital from '../models/Hospital.js';
import User, { USER_ROLES } from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import {
  AMBULANCE_AVAILABILITY_STATUS,
  AMBULANCE_OPERATIONAL_STATUS,
  AMBULANCE_OPERATIONAL_TRANSITIONS,
  DRIVER_EMPLOYMENT_STATUS,
  DRIVER_LICENCE_STATUS,
  HOSPITAL_APPROVAL_STATUS
} from '../utils/constants.js';

const sameId = (a, b) => a && b && a.toString() === b.toString();
const isManager = (user) => user?.role === USER_ROLES.ADMIN || user?.role === USER_ROLES.HOSPITAL;
const safe = (doc) => {
  if (!doc) return null;
  const result = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  result.id = result._id?.toString?.() || result.id;
  delete result.password;
  if (result.hospital) {
    result.hospital = typeof result.hospital.toObject === 'function' ? result.hospital.toObject() : { ...result.hospital };
    delete result.hospital.ownerUser;
  }
  return result;
};

const hospitalFor = async (id) => {
  const hospital = await Hospital.findById(id).select('+ownerUser');
  if (!hospital) throw new ApiError(404, 'Hospital not found');
  if (hospital.approvalStatus === HOSPITAL_APPROVAL_STATUS.SUSPENDED) throw new ApiError(409, 'Hospital is suspended');
  return hospital;
};
const assertHospitalAccess = (user, hospital) => {
  if (user?.role === USER_ROLES.HOSPITAL && !sameId(hospital.ownerUser, user._id)) throw new ApiError(403, 'Hospital Users may only manage their own Hospital ambulances');
};
const assertDriver = async (driverId, session) => {
  if (!driverId) return null;
  const query = Driver.findById(driverId).select('+user +licenceVerificationStatus');
  if (session && query.session) query.session(session);
  const driver = await query;
  if (!driver || driver.employmentStatus !== DRIVER_EMPLOYMENT_STATUS.ACTIVE || driver.licenceVerificationStatus !== DRIVER_LICENCE_STATUS.VERIFIED) throw new ApiError(409, 'Only active, verified Drivers may be assigned');
  const userQuery = User.findById(driver.user).select('isActive isVerified');
  if (session && userQuery.session) userQuery.session(session);
  const account = await userQuery;
  if (!account?.isActive || !account.isVerified) throw new ApiError(409, 'Assigned Driver account is unavailable');
  return driver;
};

export const registerAmbulance = async (user, input) => {
  if (!isManager(user)) throw new ApiError(403, 'Only HOSPITAL or ADMIN Users may register ambulances');
  const hospital = await hospitalFor(input.hospitalId); assertHospitalAccess(user, hospital);
  if (input.assignedDriver && (hospital.approvalStatus !== HOSPITAL_APPROVAL_STATUS.APPROVED || !hospital.isActive)) {
    throw new ApiError(409, 'Only an active, approved Hospital may assign Drivers');
  }
  const registrationNumber = String(input.registrationNumber || '').trim().toUpperCase();
  if (!registrationNumber) throw new ApiError(400, 'Registration number is required');
  const fields = { registrationNumber, hospital: hospital._id, category: input.category, facilities: input.facilities || [], description: input.description, isActive: false, operationalStatus: AMBULANCE_OPERATIONAL_STATUS.OUT_OF_SERVICE, availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE };
  if (!input.assignedDriver) {
    try { const created = await Ambulance.create(fields); return { ...safe(created), hospitalId: created.hospital?.toString?.() || created.hospital }; }
    catch (error) {
      if (error?.code === 11000) throw new ApiError(409, 'An ambulance with this registration number already exists');
      throw error;
    }
  }
  let session;
  try {
    session = await mongoose.startSession();
    let created;
    await session.withTransaction(async () => {
      const driver = await assertDriver(input.assignedDriver, session);
      const [ambulance] = await Ambulance.create([{ ...fields, ...(driver ? { assignedDriver: driver._id } : {}) }], { session });
      // The Driver schema validator checks Ambulance existence outside the
      // transaction session. The ambulance is intentionally uncommitted here,
      // so assignment validity has already been established by this service's
      // transaction-scoped checks; do not rerun that validator without session.
      if (driver) await Driver.findOneAndUpdate({ _id: driver._id, employmentStatus: DRIVER_EMPLOYMENT_STATUS.ACTIVE, licenceVerificationStatus: DRIVER_LICENCE_STATUS.VERIFIED }, { $set: { assignedAmbulance: ambulance._id } }, { session });
      created = ambulance;
    });
    return { ...safe(created), hospitalId: created.hospital?.toString?.() || created.hospital };
  } catch (error) {
    if (error?.code === 20 || /replica set|transaction numbers/i.test(error?.message || '')) throw new ApiError(503, 'Ambulance assignment requires MongoDB replica set transaction support');
    throw error;
  } finally { if (session) await session.endSession(); }
};

const publicProjection = (doc) => {
  const result = safe(doc);
  if (result) {
    result.id = result._id?.toString?.() || result.id;
    delete result.registrationNumber;
    delete result.assignedDriver;
    delete result.assignedDriverId;
  }
  return result;
};

export const listAmbulances = async (user, options = {}) => {
  if (!user && ['isActive', 'operationalStatus', 'availabilityStatus', 'assignedDriver'].some((key) => options[key] !== undefined)) throw new ApiError(403, 'Authentication required for private ambulance filters');
  const page = Number(options.page || 1); const limit = Math.min(Number(options.limit || 20), 100); const query = {};
  if (!user || user.role === USER_ROLES.PATIENT) Object.assign(query, { isActive: true, operationalStatus: AMBULANCE_OPERATIONAL_STATUS.READY, availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE });
  else {
    if (options.isActive !== undefined) query.isActive = options.isActive;
    if (options.operationalStatus) query.operationalStatus = options.operationalStatus;
    if (options.availabilityStatus) query.availabilityStatus = options.availabilityStatus;
    if (user.role === USER_ROLES.HOSPITAL) query.hospital = { $in: await Hospital.distinct('_id', { ownerUser: user._id }) };
  }
  if (options.category) query.category = options.category;
  if (options.facility) query.facilities = { $all: Array.isArray(options.facility) ? options.facility : [options.facility] };
  if (options.hospitalId) query.hospital = options.hospitalId;
  const [docs, total] = await Promise.all([Ambulance.find(query).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate('hospital'), Ambulance.countDocuments(query)]);
  return { items: docs.map((doc) => user ? safe(doc) : publicProjection(doc)), page, limit, total, totalPages: Math.ceil(total / limit) };
};

export const searchNearbyAmbulances = async ({ latitude, longitude, radiusKm = 25, category, facility, page = 1, limit = 20 }) => {
  const facilities = facility ? (Array.isArray(facility) ? facility : [facility]) : [];
  const pipeline = [
    { $match: { isActive: true, operationalStatus: AMBULANCE_OPERATIONAL_STATUS.READY, availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE, assignedDriver: { $exists: true, $ne: null }, ...(category ? { category } : {}), ...(facilities.length ? { facilities: { $all: facilities } } : {}) } },
    { $lookup: { from: 'hospitals', let: { hospitalId: '$hospital' }, pipeline: [
      { $match: { $expr: { $eq: ['$_id', '$$hospitalId'] } } },
      { $match: { approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED, isActive: true } }
    ], as: 'hospital' } },
    { $unwind: '$hospital' },
    { $lookup: { from: 'drivers', let: { driverId: '$assignedDriver' }, pipeline: [
      { $match: { $expr: { $eq: ['$_id', '$$driverId'] }, employmentStatus: DRIVER_EMPLOYMENT_STATUS.ACTIVE, licenceVerificationStatus: DRIVER_LICENCE_STATUS.VERIFIED } },
      { $lookup: { from: 'users', localField: 'user', foreignField: '_id', as: 'driverUser' } },
      { $unwind: '$driverUser' },
      { $match: { 'driverUser.isActive': true, 'driverUser.isVerified': true } },
      { $project: { _id: 1 } }
    ], as: 'eligibleDriver' } },
    { $unwind: '$eligibleDriver' },
    { $lookup: { from: 'locations', let: { ambulanceId: '$_id' }, pipeline: [{ $match: { $expr: { $eq: ['$ambulance', '$$ambulanceId'] } } }, { $sort: { recordedAt: -1 } }, { $limit: 1 }], as: 'latestLocation' } },
    { $unwind: '$latestLocation' },
    { $match: { $or: [
      { 'latestLocation.recordedAt': { $gte: new Date(Date.now() - 300000) } },
      { 'latestLocation.source': 'DEMO' }
    ], 'latestLocation.booking': null } },
    { $addFields: { distanceKm: { $multiply: [111.32, { $sqrt: { $add: [
      { $pow: [{ $subtract: [{ $arrayElemAt: ['$latestLocation.location.coordinates', 0] }, Number(longitude)] }, 2] },
      { $pow: [{ $subtract: [{ $arrayElemAt: ['$latestLocation.location.coordinates', 1] }, Number(latitude)] }, 2] }
    ] } }] } } },
    { $match: { distanceKm: { $lte: Number(radiusKm) } } },
    { $sort: { distanceKm: 1 } },
    { $facet: { items: [{ $skip: (Number(page) - 1) * Number(limit) }, { $limit: Number(limit) }], count: [{ $count: 'total' }] } }
  ];
  const [result = {}] = await Ambulance.aggregate(pipeline);
  const items = (result.items || []).map((item) => {
    const hospital = item.hospital ? { ...item.hospital } : item.hospital;
    if (hospital) delete hospital.ownerUser;
    return {
      id: item._id.toString(),
      category: item.category,
      facilities: item.facilities || [],
      demoLocation: item.latestLocation?.source === 'DEMO',
      distanceKm: Number(Number(item.distanceKm || 0).toFixed(1)),
      location: item.latestLocation?.location,
      locationRecordedAt: item.latestLocation?.recordedAt,
      hospital: hospital && { id: hospital._id, name: hospital.name, city: hospital.city }
    };
  });
  return { items, page: Number(page), limit: Number(limit), total: result.count?.[0]?.total || 0, locationFreshnessSeconds: 300 };
};

export const getAvailableAmbulances = async (filters = {}) => {
  const hasLongitude = filters.longitude !== undefined;
  const hasLatitude = filters.latitude !== undefined;
  if (hasLongitude !== hasLatitude) throw new ApiError(400, 'Longitude and latitude must be provided together');
  const query = { isActive: true, operationalStatus: AMBULANCE_OPERATIONAL_STATUS.READY, availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE };
  if (filters.category) query.category = filters.category;
  if (filters.hospital) query.hospital = filters.hospital;
  if (hasLongitude) {
    query.location = { $near: { $geometry: { type: 'Point', coordinates: [Number(filters.longitude), Number(filters.latitude)] }, ...(filters.maxDistance ? { $maxDistance: Number(filters.maxDistance) } : {}) } };
  }
  return Ambulance.find(query).sort({ createdAt: -1 });
};

export const getAmbulance = async (id, user) => {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, 'Invalid ambulance ID');
  const ambulance = await Ambulance.findById(id).populate('hospital'); if (!ambulance) throw new ApiError(404, 'Ambulance not found');
  if (user?.role === USER_ROLES.HOSPITAL && !sameId(ambulance.hospital?.ownerUser, user._id)) throw new ApiError(403, 'You cannot access this ambulance');
  return user ? safe(ambulance) : publicProjection(ambulance);
};
export const getAmbulanceById = getAmbulance;

export const updateAmbulance = async (id, user, input) => {
  if (Object.prototype.hasOwnProperty.call(input, 'assignedDriver')) {
    let session;
    try {
      session = await mongoose.startSession();
      let updated;
      await session.withTransaction(async () => {
        const ambulanceQuery = Ambulance.findById(id);
        ambulanceQuery.session(session);
        const ambulance = await ambulanceQuery;
        if (!ambulance) throw new ApiError(404, 'Ambulance not found');

        const hospitalQuery = Hospital.findById(ambulance.hospital).select('+ownerUser');
        hospitalQuery.session(session);
        const hospital = await hospitalQuery;
        if (!hospital) throw new ApiError(404, 'Hospital not found');
        assertHospitalAccess(user, hospital);
        if (hospital.approvalStatus !== HOSPITAL_APPROVAL_STATUS.APPROVED || !hospital.isActive) {
          throw new ApiError(409, 'Only an active, approved Hospital may assign Drivers');
        }

        for (const key of ['registrationNumber', 'category', 'facilities', 'description']) {
          if (Object.prototype.hasOwnProperty.call(input, key)) {
            ambulance[key] = key === 'registrationNumber' ? String(input[key]).trim().toUpperCase() : input[key];
          }
        }

        const previousDriverId = ambulance.assignedDriver;
        const nextDriverId = input.assignedDriver || null;
        if (nextDriverId) {
          const driver = await assertDriver(nextDriverId, session);
          if (driver.assignedAmbulance && !sameId(driver.assignedAmbulance, ambulance._id)) {
            throw new ApiError(409, 'Driver is already assigned to another Ambulance');
          }
          ambulance.assignedDriver = driver._id;
          await Driver.updateOne(
            { _id: driver._id },
            { $set: { assignedAmbulance: ambulance._id } },
            { session }
          );
        } else {
          ambulance.assignedDriver = undefined;
        }
        await ambulance.save({ session, validateBeforeSave: true });
        if (previousDriverId && (!nextDriverId || !sameId(previousDriverId, nextDriverId))) {
          await Driver.updateOne(
            { _id: previousDriverId, assignedAmbulance: ambulance._id },
            { $unset: { assignedAmbulance: 1 } },
            { session }
          );
        }
        updated = ambulance;
      });
      return safe(updated);
    } catch (error) {
      if (error?.code === 20 || /replica set|transaction numbers/i.test(error?.message || '')) {
        throw new ApiError(503, 'Ambulance assignment requires MongoDB replica set transaction support');
      }
      throw error;
    } finally {
      if (session) await session.endSession();
    }
  }
  const ambulance = await Ambulance.findById(id); if (!ambulance) throw new ApiError(404, 'Ambulance not found');
  if (user?.role === USER_ROLES.HOSPITAL) assertHospitalAccess(user, await hospitalFor(ambulance.hospital));
  for (const key of ['registrationNumber', 'category', 'facilities', 'description']) if (Object.prototype.hasOwnProperty.call(input, key)) ambulance[key] = key === 'registrationNumber' ? String(input[key]).trim().toUpperCase() : input[key];
  await ambulance.save(); return safe(ambulance);
};
export const updateOperationalStatus = async (id, user, next) => {
  const ambulance = await Ambulance.findById(id); if (!ambulance) throw new ApiError(404, 'Ambulance not found'); if (user?.role === USER_ROLES.HOSPITAL) assertHospitalAccess(user, await hospitalFor(ambulance.hospital));
  if (await Booking.exists({ ambulance: id, status: { $in: ['PENDING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS'] } })) throw new ApiError(409, 'Ambulance has an active booking');
  if (next !== ambulance.operationalStatus && !AMBULANCE_OPERATIONAL_TRANSITIONS[ambulance.operationalStatus]?.includes(next)) throw new ApiError(409, 'Invalid ambulance operational status transition');
  ambulance.operationalStatus = next;
  if (next === AMBULANCE_OPERATIONAL_STATUS.READY) {
    const operator = await hospitalFor(ambulance.hospital);
    if (operator.approvalStatus !== HOSPITAL_APPROVAL_STATUS.APPROVED || !operator.isActive) {
      throw new ApiError(409, 'Only an active, approved Hospital may activate an ambulance');
    }
    ambulance.isActive = true;
  } else {
    ambulance.availabilityStatus = AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE;
  }
  await ambulance.save(); return safe(ambulance);
};
export const updateAvailability = async (id, user, next) => {
  const ambulance = await Ambulance.findById(id); if (!ambulance) throw new ApiError(404, 'Ambulance not found');
  if (next === AMBULANCE_AVAILABILITY_STATUS.RESERVED) throw new ApiError(409, 'Reserved status is controlled by booking dispatch');
  if (await Booking.exists({ ambulance: id, status: { $in: ['PENDING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS'] } })) throw new ApiError(409, 'Ambulance has an active booking');
  if (user?.role === USER_ROLES.DRIVER) { const driver = await Driver.findOne({ user: user._id }); if (!driver || (!sameId(driver.assignedAmbulance, id) && !sameId(ambulance.assignedDriver, driver._id))) throw new ApiError(403, 'Driver may only update their assigned ambulance'); }
  else if (user?.role === USER_ROLES.HOSPITAL) assertHospitalAccess(user, await hospitalFor(ambulance.hospital));
  if (next === AMBULANCE_AVAILABILITY_STATUS.AVAILABLE && (!ambulance.isActive || ambulance.operationalStatus !== AMBULANCE_OPERATIONAL_STATUS.READY)) throw new ApiError(409, 'Only active READY ambulances may be AVAILABLE');
  ambulance.availabilityStatus = next; await ambulance.save(); return user?.role === USER_ROLES.DRIVER ? publicProjection(ambulance) : safe(ambulance);
};
export const deactivateAmbulance = async (id, user) => { const ambulance = await Ambulance.findById(id); if (!ambulance) throw new ApiError(404, 'Ambulance not found'); if (user?.role === USER_ROLES.HOSPITAL) assertHospitalAccess(user, await hospitalFor(ambulance.hospital)); if (await Booking.exists({ ambulance: id, status: { $in: ['PENDING', 'ACCEPTED', 'ARRIVED', 'IN_PROGRESS'] } })) throw new ApiError(409, 'Ambulance has an active booking'); ambulance.isActive = false; ambulance.availabilityStatus = AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE; ambulance.operationalStatus = AMBULANCE_OPERATIONAL_STATUS.OUT_OF_SERVICE; await ambulance.save(); return safe(ambulance); };
export const getAllAmbulances = async (filters = {}) => listAmbulances({ role: USER_ROLES.ADMIN }, filters);
export const updateAmbulanceStatus = updateOperationalStatus;

export default { registerAmbulance, listAmbulances, searchNearbyAmbulances, getAvailableAmbulances, getAmbulance, getAmbulanceById, getAllAmbulances, updateAmbulance, updateOperationalStatus, updateAvailability, updateAmbulanceStatus, deactivateAmbulance };
