import mongoose from 'mongoose';
import Booking from '../models/Booking.js';
import Ambulance from '../models/Ambulance.js';
import Hospital from '../models/Hospital.js';
import Driver from '../models/Driver.js';
import User, { USER_ROLES } from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import Location from '../models/Location.js';
import environment from '../config/environment.js';
import { isDriverOnline } from '../sockets/driverPresence.js';
import calculateDistance from '../utils/calculateDistance.js';
import { fetchRoadRoute } from './routeService.js';
import {
  buildInitialDispatch,
  cancelOfferTimeout,
  enrichBookingResponse,
  toBookingProjection
} from './dispatchService.js';
import {
  ACTIVE_BOOKING_STATUSES,
  AMBULANCE_AVAILABILITY_STATUS,
  AMBULANCE_OPERATIONAL_STATUS,
  BOOKING_STATUS,
  BOOKING_STATUS_TRANSITIONS,
  DRIVER_EMPLOYMENT_STATUS,
  DRIVER_LICENCE_STATUS,
  HOSPITAL_APPROVAL_STATUS
} from '../utils/constants.js';

const sameId = (left, right) => left && right && left.toString() === right.toString();
const idOf = (value) => value?._id || value;
const transactionUnavailable = (error) => error?.code === 20
  || /Transaction numbers are only allowed on a replica set member or mongos|transactions? (?:are )?not supported/i.test(error?.message || '');

export const toBookingResponse = (booking) => toBookingProjection(booking);

const assertDriverEligible = async (driverId, session) => {
  if (!driverId) throw new ApiError(409, 'Ambulance has no assigned Driver');
  const driverQuery = Driver.findById(driverId).select('+user +licenceVerificationStatus');
  driverQuery.session(session);
  const driver = await driverQuery;
  if (!driver || driver.employmentStatus !== DRIVER_EMPLOYMENT_STATUS.ACTIVE
    || driver.licenceVerificationStatus !== DRIVER_LICENCE_STATUS.VERIFIED) {
    throw new ApiError(409, 'Assigned Driver is not active with a verified licence');
  }
  const userQuery = User.findById(driver.user).select('isActive isVerified');
  userQuery.session(session);
  const driverUser = await userQuery;
  if (!driverUser?.isActive || !driverUser.isVerified) throw new ApiError(409, 'Assigned Driver account is unavailable');
  return driver._id;
};
const assertDriverDispatchEligible = async (driverId, ambulance, session) => {
  if (!isDriverOnline(driverId.toString())) {
    throw new ApiError(409, 'Assigned Driver is currently offline');
  }

  const driverQuery = Driver.findById(driverId)
    .select('+assignedAmbulance');
  driverQuery.session(session);

  const driver = await driverQuery;

  if (!driver?.assignedAmbulance
    || !sameId(driver.assignedAmbulance, ambulance._id)) {
    throw new ApiError(409, 'Assigned Driver is not assigned to this Ambulance');
  }

  const activeBookingQuery = Booking.exists({
    status: { $in: ACTIVE_BOOKING_STATUSES },
    $or: [
      { driver: driverId },
      { ambulance: ambulance._id }
    ]
  });
  activeBookingQuery.session(session);

  if (await activeBookingQuery) {
    throw new ApiError(409, 'Assigned Driver or Ambulance already has an active booking');
  }

  const locationQuery = Location.findOne({ ambulance: ambulance._id })
    .sort({ recordedAt: -1, _id: -1 })
    .select('location recordedAt');

  locationQuery.session(session);

  const latestLocation = await locationQuery;

  if (!latestLocation?.recordedAt) {
    throw new ApiError(409, 'Assigned Driver has not shared a GPS location');
  }

  const locationAgeMs = Date.now() - new Date(latestLocation.recordedAt).getTime();

  if (!Number.isFinite(locationAgeMs)
    || locationAgeMs < 0
    || locationAgeMs > environment.locationStaleAfterMs) {
    throw new ApiError(409, 'Assigned Driver GPS location is stale');
  }
};

const makeIdempotencyFingerprint = (input) => JSON.stringify({
  ambulanceId: input.ambulanceId.toString(),
  destinationHospitalId: input.destinationHospitalId
    ? input.destinationHospitalId.toString()
    : null,
  pickup: { description: input.pickup.description.trim(), latitude: Number(input.pickup.latitude), longitude: Number(input.pickup.longitude) },
  requestedCategory: input.requestedCategory,
  requiredFacilities: [...(input.requiredFacilities || [])].sort()
});

const loadExistingIdempotent = async (userId, key, fingerprint) => {
  const existing = await Booking.findOne({ user: userId, idempotencyKey: key }).select('+idempotencyKey');
  if (!existing) return null;
  if (makeIdempotencyFingerprint({
    ambulanceId: idOf(existing.ambulance), destinationHospitalId: idOf(existing.destinationHospital),
    pickup: { description: existing.pickup.description, latitude: existing.pickup.location.coordinates[1], longitude: existing.pickup.location.coordinates[0] },
    requestedCategory: existing.requestedCategory, requiredFacilities: existing.requiredFacilities
  }) !== fingerprint) throw new ApiError(409, 'Idempotency key was already used for a different booking request');
  return toBookingResponse(existing);
};

export const createBooking = async (user, input, idempotencyKey) => {
  if (user?.role !== USER_ROLES.PATIENT) throw new ApiError(403, 'Only PATIENT-role Users may create bookings');
  const account = await User.findById(user._id).select('isActive isVerified role');
  if (!account?.isActive || account.role !== USER_ROLES.PATIENT) {
    throw new ApiError(403, 'An active PATIENT User account is required to book');
  }
  const fingerprint = makeIdempotencyFingerprint(input);
  if (idempotencyKey) {
    const existing = await loadExistingIdempotent(user._id, idempotencyKey, fingerprint);
    if (existing) return existing;
  }

  let route = null;
  let routeDistances = null;
  let estimatedFare = null;

  let session;
  try {
    session = await mongoose.startSession();
    let created;
    await session.withTransaction(async () => {
      const currentUserQuery = User.findById(user._id).select('isActive isVerified role');
      currentUserQuery.session(session);
      const currentUser = await currentUserQuery;
      if (!currentUser?.isActive || currentUser.role !== USER_ROLES.PATIENT) {
        throw new ApiError(403, 'An active PATIENT User account is required to book');
      }
      if (idempotencyKey) {
        const existing = await Booking.findOne({ user: user._id, idempotencyKey }).select('+idempotencyKey').session(session);
        if (existing) {
          if (makeIdempotencyFingerprint({
            ambulanceId: idOf(existing.ambulance), destinationHospitalId: idOf(existing.destinationHospital),
            pickup: { description: existing.pickup.description, latitude: existing.pickup.location.coordinates[1], longitude: existing.pickup.location.coordinates[0] },
            requestedCategory: existing.requestedCategory, requiredFacilities: existing.requiredFacilities
          }) !== fingerprint) throw new ApiError(409, 'Idempotency key was already used for a different booking request');
          created = existing;
          return;
        }
      }

      const ambulanceQuery = Ambulance.findById(input.ambulanceId);
      ambulanceQuery.session(session);
      const ambulance = await ambulanceQuery;
      if (!ambulance) throw new ApiError(404, 'Ambulance not found');
      if (!ambulance.isActive || ambulance.operationalStatus !== AMBULANCE_OPERATIONAL_STATUS.READY
        || ambulance.availabilityStatus !== AMBULANCE_AVAILABILITY_STATUS.AVAILABLE) {
        throw new ApiError(409, 'Ambulance is not currently available for booking');
      }
      if (ambulance.category !== input.requestedCategory) throw new ApiError(409, 'Ambulance category does not match the request');
      if (!(input.requiredFacilities || []).every((facility) => ambulance.facilities.includes(facility))) {
        throw new ApiError(409, 'Ambulance does not have all requested facilities');
      }

      const hospitalQuery = Hospital.findById(ambulance.hospital);
      hospitalQuery.session(session);
      const operatorHospital = await hospitalQuery;
      if (!operatorHospital?.isActive || operatorHospital.approvalStatus !== HOSPITAL_APPROVAL_STATUS.APPROVED) {
        throw new ApiError(409, 'Ambulance operator Hospital is not active and approved');
      }
                  let destination = null;

      if (input.destinationHospitalId) {
        const destinationQuery = Hospital.findById(input.destinationHospitalId);
        destinationQuery.session(session);
        destination = await destinationQuery;

        if (!destination?.isActive || destination.approvalStatus !== HOSPITAL_APPROVAL_STATUS.APPROVED) {
          throw new ApiError(409, 'Destination Hospital is not active and approved');
        }
      }
      const hasDestinationCoordinates = Number.isFinite(destination.latitude) && Number.isFinite(destination.longitude);
      if (hasDestinationCoordinates) {
        route = await fetchRoadRoute(
          { latitude: Number(input.pickup.latitude), longitude: Number(input.pickup.longitude) },
          { latitude: destination.latitude, longitude: destination.longitude }
        );
        routeDistances = [0];
        for (let index = 1; index < route.positions.length; index += 1) routeDistances.push(Number((routeDistances[index - 1] + (calculateDistance({ latitude: route.positions[index - 1][0], longitude: route.positions[index - 1][1] }, { latitude: route.positions[index][0], longitude: route.positions[index][1] }) || 0)).toFixed(4)));
        estimatedFare = Number((route.distanceKm * 30).toFixed(2));
      }
      const driverId = await assertDriverEligible(ambulance.assignedDriver, session);
      await assertDriverDispatchEligible(driverId, ambulance, session);
      const reserved = await Ambulance.findOneAndUpdate({
        _id: ambulance._id,
        isActive: true,
        operationalStatus: AMBULANCE_OPERATIONAL_STATUS.READY,
        availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE
      }, { $set: { availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.RESERVED } }, { new: true, session, runValidators: true });
      if (!reserved) throw new ApiError(409, 'Ambulance was reserved by another booking request');

      const [booking] = await Booking.create([{
        user: user._id,
        ambulance: ambulance._id,
        driver: driverId,
        destinationHospital: destination?._id || undefined,
        pickup: {
          description: input.pickup.description,
          location: { type: 'Point', coordinates: [Number(input.pickup.longitude), Number(input.pickup.latitude)] }
        },
        requestedCategory: input.requestedCategory,
        requiredFacilities: input.requiredFacilities || [],
        ...(route ? { estimatedDistance: route.distanceKm, pricePerKm: 30, estimatedFare, simulation: {
          mode: 'SIMULATED', status: 'NOT_STARTED', currentRoute: route.positions,
          routeDistances, currentRouteIndex: 0, totalRouteDistance: route.distanceKm,
          distanceTravelled: 0, remainingDistance: route.distanceKm, lastUpdatedAt: new Date()
        } } : {}),
        dispatch: buildInitialDispatch(driverId, ambulance._id),
        ...(idempotencyKey ? { idempotencyKey } : {})
      }], { session });
      created = booking;
    });
    return toBookingResponse(created);
  } catch (error) {
    if (error?.code === 11000) {
      if (idempotencyKey && (error.keyPattern?.idempotencyKey || error.message?.includes('booking_idempotency_unique'))) {
        const existing = await loadExistingIdempotent(user._id, idempotencyKey, fingerprint);
        if (existing) return existing;
      }
      throw new ApiError(409, 'Ambulance already has an active booking');
    }
    if (transactionUnavailable(error)) {
      throw new ApiError(503, 'Booking creation requires MongoDB transaction support; configure a replica set or sharded cluster');
    }
    throw error;
  } finally {
    if (session) await session.endSession();
  }
};

const bookingCriteriaFor = async (user) => {
  if (user.role === USER_ROLES.ADMIN) return {};
  if (user.role === USER_ROLES.PATIENT) return { user: user._id };
  if (user.role === USER_ROLES.DRIVER) {
    const driver = await Driver.findOne({ user: user._id });
    return { driver: driver?._id || new mongoose.Types.ObjectId('000000000000000000000000') };
  }
  if (user.role === USER_ROLES.HOSPITAL) {
    const hospitalIds = await Hospital.distinct('_id', { ownerUser: user._id });
    const ambulanceIds = await Ambulance.distinct('_id', { hospital: { $in: hospitalIds } });
    return { $or: [{ ambulance: { $in: ambulanceIds } }, { destinationHospital: { $in: hospitalIds } }] };
  }
  throw new ApiError(403, 'Insufficient permissions');
};

const maybeEnrich = (projected) => (mongoose.connection.readyState === 1
  ? enrichBookingResponse(projected).catch(() => projected)
  : Promise.resolve(projected));

export const listBookings = async (user, options = {}) => {
  const page = Number(options.page || 1);
  const limit = Number(options.limit || 20);
  const criteria = await bookingCriteriaFor(user);
  const [bookings, total] = await Promise.all([
    Booking.find(criteria).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit),
    Booking.countDocuments(criteria)
  ]);
  const items = await Promise.all(bookings.map((booking) => maybeEnrich(toBookingResponse(booking))));
  return { items, page, limit, total };
};

const assertBookingAccess = async (booking, user) => {
  if (user.role === USER_ROLES.ADMIN) return;
  if (user.role === USER_ROLES.PATIENT && sameId(booking.user, user._id)) return;
  if (user.role === USER_ROLES.DRIVER) {
    const driver = await Driver.findOne({ user: user._id });
    if (driver && sameId(booking.driver, driver._id)) return;
  }
  if (user.role === USER_ROLES.HOSPITAL) {
    const ambulance = await Ambulance.findById(booking.ambulance);
    const hospital = ambulance && await Hospital.findById(ambulance.hospital).select('+ownerUser');
    if (hospital && sameId(hospital.ownerUser, user._id)) return;
    const destination = await Hospital.findById(booking.destinationHospital).select('+ownerUser');
    if (destination && sameId(destination.ownerUser, user._id)) return;
  }
  throw new ApiError(404, 'Booking not found');
};

export const getBooking = async (bookingId, user) => {
  const booking = await Booking.findById(bookingId);
  if (!booking) throw new ApiError(404, 'Booking not found');
  await assertBookingAccess(booking, user);
  return maybeEnrich(toBookingResponse(booking));
};

const timestampFor = {
  [BOOKING_STATUS.ACCEPTED]: 'acceptedAt',
  [BOOKING_STATUS.REJECTED]: 'rejectedAt',
  [BOOKING_STATUS.ARRIVED]: 'arrivedAt',
  [BOOKING_STATUS.IN_PROGRESS]: 'startedAt',
  [BOOKING_STATUS.COMPLETED]: 'completedAt',
  [BOOKING_STATUS.CANCELLED]: 'cancelledAt'
};

const releaseAmbulance = async (booking, session) => {
  const ambulanceQuery = Ambulance.findById(booking.ambulance);
  ambulanceQuery.session(session);
  const ambulance = await ambulanceQuery;
  const hospital = ambulance && await Hospital.findById(ambulance.hospital).session(session);
  const canReturnAvailable = ambulance?.isActive && ambulance.operationalStatus === AMBULANCE_OPERATIONAL_STATUS.READY
    && hospital?.isActive && hospital.approvalStatus === HOSPITAL_APPROVAL_STATUS.APPROVED;
  let driverEligible = false;
  if (canReturnAvailable && ambulance.assignedDriver) {
    try {
      await assertDriverEligible(ambulance.assignedDriver, session);
      driverEligible = true;
    } catch {
      driverEligible = false;
    }
  }
  if (ambulance) {
    await Ambulance.updateOne({ _id: ambulance._id }, { $set: {
      availabilityStatus: canReturnAvailable && driverEligible ? AMBULANCE_AVAILABILITY_STATUS.AVAILABLE : AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE
    } }, { session, runValidators: true });
  }
};

export const transitionBooking = async (bookingId, user, nextStatus, cancellationReason) => {
  let session;
  try {
    session = await mongoose.startSession();
    let changed;
    await session.withTransaction(async () => {
      const booking = await Booking.findById(bookingId).session(session);
      if (!booking) throw new ApiError(404, 'Booking not found');
      await assertBookingAccess(booking, user);
      const allowed = BOOKING_STATUS_TRANSITIONS[booking.status] || [];
      if (!allowed.includes(nextStatus)) throw new ApiError(409, `Booking cannot transition from ${booking.status} to ${nextStatus}`);

      if (user.role === USER_ROLES.PATIENT && (nextStatus !== BOOKING_STATUS.CANCELLED || !sameId(booking.user, user._id))) {
        throw new ApiError(403, 'Users may only cancel their own bookings');
      }
      if (user.role === USER_ROLES.DRIVER) {
        if (![BOOKING_STATUS.ACCEPTED, BOOKING_STATUS.REJECTED, BOOKING_STATUS.ARRIVED, BOOKING_STATUS.IN_PROGRESS, BOOKING_STATUS.COMPLETED].includes(nextStatus)) {
          throw new ApiError(403, 'Driver is not permitted to perform this booking transition');
        }
      }
      if (user.role === USER_ROLES.HOSPITAL && nextStatus !== BOOKING_STATUS.REJECTED) {
        throw new ApiError(403, 'Hospital Users may only reject pending bookings');
      }
      if (user.role !== USER_ROLES.ADMIN && user.role !== USER_ROLES.PATIENT && user.role !== USER_ROLES.DRIVER && user.role !== USER_ROLES.HOSPITAL) {
        throw new ApiError(403, 'Insufficient permissions');
      }
      if (user.role === USER_ROLES.PATIENT && nextStatus === BOOKING_STATUS.CANCELLED && booking.status === BOOKING_STATUS.IN_PROGRESS) {
        throw new ApiError(409, 'A booking cannot be cancelled after it has started');
      }

      if (nextStatus === BOOKING_STATUS.IN_PROGRESS && booking.simulation) {
        booking.simulation.status = 'RUNNING';
        booking.simulation.simulationStartedAt ||= new Date();
        booking.simulation.lastUpdatedAt = new Date();
      }
      if (nextStatus === BOOKING_STATUS.COMPLETED) {
        const completedAt = new Date();
        const persistedDistance = booking.simulation?.totalRouteDistance || booking.estimatedDistance;
        if (persistedDistance != null) {
          booking.actualDistance = Number(persistedDistance.toFixed(2));
          booking.finalFare = Number((booking.actualDistance * (booking.pricePerKm || 30)).toFixed(2));
          booking.fareCalculatedAt = completedAt;
        }
        if (booking.simulation) {
          booking.simulation.status = 'COMPLETED';
          booking.simulation.currentRouteIndex = Math.max(0, (booking.simulation.currentRoute?.length || 1) - 1);
          booking.simulation.distanceTravelled = booking.actualDistance;
          booking.simulation.remainingDistance = 0;
          booking.simulation.simulationCompletedAt = completedAt;
          booking.simulation.lastUpdatedAt = completedAt;
        }
      }

      booking.status = nextStatus;
      if (timestampFor[nextStatus]) booking[timestampFor[nextStatus]] = new Date();
      if (nextStatus === BOOKING_STATUS.CANCELLED) {
        booking.cancellation = { by: user._id, reason: cancellationReason, at: new Date() };
        if (booking.dispatch) {
          booking.dispatch.state = 'CANCELLED';
          booking.dispatch.expiresAt = undefined;
          booking.dispatch.history = [
            ...(booking.dispatch.history || []),
            { driver: booking.driver, ambulance: booking.ambulance, action: 'CANCELLED', reason: cancellationReason, at: new Date() }
          ];
        }
      }
      await booking.save({ session });
      if (![...ACTIVE_BOOKING_STATUSES].includes(nextStatus)) await releaseAmbulance(booking, session);
      changed = booking;
    });
    if (![...ACTIVE_BOOKING_STATUSES].includes(nextStatus) || nextStatus === BOOKING_STATUS.ACCEPTED) {
      cancelOfferTimeout(bookingId);
    }
    return toBookingResponse(changed);
  } catch (error) {
    if (transactionUnavailable(error)) throw new ApiError(503, 'Booking lifecycle updates require MongoDB transaction support; configure a replica set or sharded cluster');
    throw error;
  } finally {
    if (session) await session.endSession();
  }
};

export const updateSimulationProgress = async (bookingId, user, currentRouteIndex) => {
  const booking = await Booking.findById(bookingId);
  if (!booking) throw new ApiError(404, 'Booking not found');
  await assertBookingAccess(booking, user);
  if (booking.status !== BOOKING_STATUS.IN_PROGRESS) throw new ApiError(409, 'Simulation progress is only available during an active ride');
  if (booking.simulation?.status === 'COMPLETED') return toBookingResponse(booking);
  const routeLength = booking.simulation?.currentRoute?.length || 0;
  const index = Math.max(0, Math.min(Number(currentRouteIndex), Math.max(0, routeLength - 1)));
  const distances = booking.simulation.routeDistances || [];
  const travelled = Number((distances[index] ?? (booking.simulation.totalRouteDistance * (routeLength > 1 ? index / (routeLength - 1) : 0))).toFixed(2));
  booking.simulation.currentRouteIndex = index;
  booking.simulation.distanceTravelled = travelled;
  booking.simulation.remainingDistance = Number(Math.max(0, booking.simulation.totalRouteDistance - travelled).toFixed(2));
  booking.simulation.status = index >= routeLength - 1 ? 'COMPLETED' : 'RUNNING';
  booking.simulation.lastUpdatedAt = new Date();
  if (booking.simulation.status === 'COMPLETED') booking.simulation.simulationCompletedAt ||= new Date();
  await booking.save();
  return toBookingResponse(booking);
};

export default { createBooking, listBookings, getBooking, transitionBooking, updateSimulationProgress };
