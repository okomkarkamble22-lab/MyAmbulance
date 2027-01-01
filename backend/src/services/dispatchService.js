import mongoose from 'mongoose';
import environment from '../config/environment.js';
import Ambulance from '../models/Ambulance.js';
import Booking from '../models/Booking.js';
import Driver from '../models/Driver.js';
import Hospital from '../models/Hospital.js';
import Location from '../models/Location.js';
import User, { USER_ROLES } from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import calculateDistance from '../utils/calculateDistance.js';
import {
  AMBULANCE_AVAILABILITY_STATUS,
  AMBULANCE_OPERATIONAL_STATUS,
  BOOKING_STATUS,
  DRIVER_EMPLOYMENT_STATUS,
  DRIVER_LICENCE_STATUS,
  HOSPITAL_APPROVAL_STATUS
} from '../utils/constants.js';
import { findNextEligibleCandidate } from './matchingService.js';
import {
  emitBookingEvent,
  emitDispatchOffer,
  emitDispatchOfferClosed,
  emitDispatchStateToSubscribers
} from '../sockets/realtimeEvents.js';

const offerTimers = new Map();
const idOf = (value) => value?._id || value;
const sameId = (left, right) => left && right && left.toString() === right.toString();

export const getDispatchOfferTimeoutMs = () => environment.dispatchOfferTimeoutMs;

export const buildInitialDispatch = (driverId, ambulanceId, timeoutMs = getDispatchOfferTimeoutMs()) => {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + timeoutMs);
  return {
    state: 'OFFERING',
    currentDriver: driverId,
    currentAmbulance: ambulanceId,
    offeredAt: now,
    expiresAt,
    attempt: 1,
    rejectedDriverIds: [],
    timedOutDriverIds: [],
    history: [{ driver: driverId, ambulance: ambulanceId, action: 'OFFERED', at: now }]
  };
};

export const cancelOfferTimeout = (bookingId) => {
  if (!bookingId) return;
  const key = bookingId.toString();
  const timer = offerTimers.get(key);
  if (timer) {
    clearTimeout(timer);
    offerTimers.delete(key);
  }
};

export const clearAllOfferTimers = () => {
  for (const timer of offerTimers.values()) clearTimeout(timer);
  offerTimers.clear();
};

const toSafeDriver = (driver) => (driver ? {
  id: driver._id.toString(),
  displayName: driver.displayName,
  experienceYears: driver.experienceYears ?? null
} : null);

const toSafeAmbulance = (ambulance) => (ambulance ? {
  id: ambulance._id.toString(),
  registrationNumber: ambulance.registrationNumber,
  category: ambulance.category,
  facilities: ambulance.facilities || []
} : null);

const toSafeHospital = (hospital) => (hospital ? {
  id: hospital._id.toString(),
  name: hospital.name,
  address: hospital.address,
  city: hospital.city,
  latitude: hospital.latitude,
  longitude: hospital.longitude
} : null);

const toDispatchSummary = (booking) => {
  if (!booking?.dispatch) return null;
  return {
    state: booking.dispatch.state,
    attempt: booking.dispatch.attempt || 0,
    offeredAt: booking.dispatch.offeredAt || null,
    expiresAt: booking.dispatch.expiresAt || null,
    rejectedCount: booking.dispatch.rejectedDriverIds?.length || 0,
    timedOutCount: booking.dispatch.timedOutDriverIds?.length || 0
  };
};

export const enrichBookingResponse = async (bookingResponse) => {
  if (!bookingResponse?.id) return bookingResponse;
  const [driver, ambulance, hospital] = await Promise.all([
    bookingResponse.driverId
      ? Driver.findById(bookingResponse.driverId).select('displayName experienceYears').lean().catch(() => null)
      : null,
    bookingResponse.ambulanceId
      ? Ambulance.findById(bookingResponse.ambulanceId).select('registrationNumber category facilities hospital').lean().catch(() => null)
      : null,
    bookingResponse.destinationHospitalId
      ? Hospital.findById(bookingResponse.destinationHospitalId).select('name address city latitude longitude').lean().catch(() => null)
      : null
  ]);
  const operatorHospital = ambulance?.hospital
    ? await Hospital.findById(ambulance.hospital)
        .select('latitude longitude')
        .lean()
        .catch(() => null)
    : null;
  let distanceKm = null;
  const coords = bookingResponse.pickup?.location?.coordinates;
  if (coords?.length === 2 && ambulance) {
    const pickupPoint = { latitude: coords[1], longitude: coords[0] };
    const latestLoc = await Location.findOne({ ambulance: ambulance._id })
      .sort({ recordedAt: -1, _id: -1 })
      .select('location')
      .lean()
      .catch(() => null);
    const ambPoint = latestLoc?.location?.coordinates?.length === 2
      ? { latitude: latestLoc.location.coordinates[1], longitude: latestLoc.location.coordinates[0] }
      : operatorHospital;
    distanceKm = ambPoint ? calculateDistance(pickupPoint, ambPoint) : null;
  }

  return {
    ...bookingResponse,
    driverDetails: toSafeDriver(driver),
    ambulanceDetails: toSafeAmbulance(ambulance),
    destinationHospitalDetails: toSafeHospital(hospital),
    ...(distanceKm != null ? { distanceKm } : {})
  };
};

export const toBookingProjection = (booking) => ({
  id: booking._id?.toString?.() || booking._id,
  bookingReference: booking.bookingReference,
  ambulanceId: idOf(booking.ambulance)?.toString?.() || idOf(booking.ambulance),
  driverId: idOf(booking.driver)?.toString?.() || idOf(booking.driver) || null,
  destinationHospitalId: idOf(booking.destinationHospital)?.toString?.() || idOf(booking.destinationHospital),
  pickup: booking.pickup,
  requestedCategory: booking.requestedCategory,
  requiredFacilities: booking.requiredFacilities || [],
  status: booking.status,
  dispatch: toDispatchSummary(booking),
  acceptedAt: booking.acceptedAt,
  rejectedAt: booking.rejectedAt,
  arrivedAt: booking.arrivedAt,
  startedAt: booking.startedAt,
  completedAt: booking.completedAt,
  cancelledAt: booking.cancelledAt,
  estimatedDistance: booking.estimatedDistance ?? null,
  actualDistance: booking.actualDistance ?? null,
  pricePerKm: booking.pricePerKm ?? 30,
  estimatedFare: booking.estimatedFare ?? null,
  finalFare: booking.finalFare ?? null,
  fareCalculatedAt: booking.fareCalculatedAt ?? null,
  simulation: booking.simulation ? {
    mode: booking.simulation.mode,
    status: booking.simulation.status,
    currentRoute: booking.simulation.currentRoute,
    currentRouteIndex: booking.simulation.currentRouteIndex || 0,
    totalRouteDistance: booking.simulation.totalRouteDistance ?? null,
    distanceTravelled: booking.simulation.distanceTravelled ?? 0,
    remainingDistance: booking.simulation.remainingDistance ?? null,
    simulationStartedAt: booking.simulation.simulationStartedAt ?? null,
    simulationPausedAt: booking.simulation.simulationPausedAt ?? null,
    simulationCompletedAt: booking.simulation.simulationCompletedAt ?? null,
    lastUpdatedAt: booking.simulation.lastUpdatedAt ?? null
  } : null,
  cancellation: booking.cancellation ? { reason: booking.cancellation.reason, at: booking.cancellation.at } : undefined,
  createdAt: booking.createdAt,
  updatedAt: booking.updatedAt
});

export const emitOfferForBooking = async (bookingResponse) => {
  if (!bookingResponse?.driverId || bookingResponse.status !== BOOKING_STATUS.PENDING) return;
  const enriched = bookingResponse.destinationHospitalDetails
    ? bookingResponse
    : await enrichBookingResponse(bookingResponse);
  const timeoutMs = getDispatchOfferTimeoutMs();
  const offeredAt = enriched.dispatch?.offeredAt || new Date().toISOString();
  const expiresAt = enriched.dispatch?.expiresAt || new Date(Date.now() + timeoutMs).toISOString();

  emitDispatchOffer(enriched.driverId, {
    bookingId: enriched.id,
    bookingReference: enriched.bookingReference,
    pickup: enriched.pickup,
    destinationHospital: enriched.destinationHospitalDetails || null,
    distanceKm: enriched.distanceKm ?? null,
    requestedCategory: enriched.requestedCategory,
    requiredFacilities: enriched.requiredFacilities || [],
    attempt: enriched.dispatch?.attempt || 1,
    offeredAt,
    expiresAt,
    timeoutMs
  });
};

export const scheduleOfferTimeout = (bookingId, attempt, expiresAt) => {
  if (!bookingId || !expiresAt) return;
  const key = bookingId.toString();
  cancelOfferTimeout(key);
  const delayMs = Math.max(0, new Date(expiresAt).getTime() - Date.now());
  const timer = setTimeout(() => {
    offerTimers.delete(key);
    void handleOfferTimeout(key, attempt).catch((error) => {
      if (process.env.NODE_ENV !== 'test') {
        console.error('Dispatch offer timeout handler failed:', error.message);
      }
    });
  }, delayMs);
  if (typeof timer.unref === 'function') timer.unref();
  offerTimers.set(key, timer);
};

const releaseAmbulance = async (ambulanceId, session) => {
  if (!ambulanceId) return;
  const ambulance = await Ambulance.findById(ambulanceId).session(session);
  if (!ambulance) return;
  const hospital = await Hospital.findById(ambulance.hospital).session(session);
  let driverEligible = false;
  if (ambulance.assignedDriver) {
    const driver = await Driver.findById(ambulance.assignedDriver).select('+user +licenceVerificationStatus').session(session);
    if (driver && driver.employmentStatus === DRIVER_EMPLOYMENT_STATUS.ACTIVE
      && driver.licenceVerificationStatus === DRIVER_LICENCE_STATUS.VERIFIED) {
      const driverUser = await User.findById(driver.user).select('isActive isVerified').session(session);
      driverEligible = Boolean(driverUser?.isActive && driverUser.isVerified);
    }
  }
  const canReturnAvailable = ambulance.isActive
    && ambulance.operationalStatus === AMBULANCE_OPERATIONAL_STATUS.READY
    && hospital?.isActive
    && hospital.approvalStatus === HOSPITAL_APPROVAL_STATUS.APPROVED
    && driverEligible;
  await Ambulance.updateOne(
    { _id: ambulance._id },
    { $set: { availabilityStatus: canReturnAvailable ? AMBULANCE_AVAILABILITY_STATUS.AVAILABLE : AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE } },
    { session, runValidators: true }
  );
};

const assertDriverEligibleForAccept = async (driverId, session) => {
  const driver = await Driver.findById(driverId).select('+user +licenceVerificationStatus +assignedAmbulance').session(session);
  if (!driver || driver.employmentStatus !== DRIVER_EMPLOYMENT_STATUS.ACTIVE
    || driver.licenceVerificationStatus !== DRIVER_LICENCE_STATUS.VERIFIED) {
    throw new ApiError(403, 'Driver must be active with a verified licence to accept bookings');
  }
  const driverUser = await User.findById(driver.user).select('isActive isVerified').session(session);
  if (!driverUser?.isActive || !driverUser.isVerified) {
    throw new ApiError(403, 'Driver account is unavailable');
  }
  return driver;
};

/**
 * Atomically accepts a pending dispatch offer assigned to the authenticated Driver.
 * Prevents duplicate acceptance across concurrent Drivers or after timeout/cancellation.
 */
export const acceptOffer = async (bookingId, user) => {
  if (user.role !== USER_ROLES.DRIVER) {
    throw new ApiError(403, 'Only DRIVER accounts may accept booking offers');
  }

  let session;
  let acceptedBooking;
  try {
    session = await mongoose.startSession();
    await session.withTransaction(async () => {
      const driver = await Driver.findOne({ user: user._id }).select('+user +licenceVerificationStatus +assignedAmbulance').session(session);
      if (!driver) throw new ApiError(403, 'Driver profile not found');
      await assertDriverEligibleForAccept(driver._id, session);

      const booking = await Booking.findById(bookingId).session(session);
      if (!booking || !sameId(booking.driver, driver._id)) {
        throw new ApiError(404, 'Booking not found');
      }
      if (booking.status !== BOOKING_STATUS.PENDING) {
        throw new ApiError(409, `Booking cannot be accepted from status ${booking.status}`);
      }
      if (booking.dispatch?.expiresAt && new Date(booking.dispatch.expiresAt).getTime() <= Date.now()) {
        throw new ApiError(409, 'This booking offer has expired');
      }

      const now = new Date();
      const updated = await Booking.findOneAndUpdate(
        { _id: booking._id, status: BOOKING_STATUS.PENDING, driver: driver._id },
        {
          $set: {
            status: BOOKING_STATUS.ACCEPTED,
            acceptedAt: now,
            'dispatch.state': 'ACCEPTED',
            'dispatch.currentDriver': driver._id,
            'dispatch.currentAmbulance': booking.ambulance
          },
          $push: {
            'dispatch.history': {
              driver: driver._id,
              ambulance: booking.ambulance,
              action: 'ACCEPTED',
              at: now
            }
          }
        },
        { new: true, session, runValidators: true }
      );
      if (!updated) throw new ApiError(409, 'Booking was already accepted, rejected, or reassigned');
      acceptedBooking = updated;
    });
  } finally {
    if (session) await session.endSession();
  }

  cancelOfferTimeout(bookingId);
  const enriched = await enrichBookingResponse(toBookingProjection(acceptedBooking));
  emitDispatchOfferClosed(acceptedBooking.driver, {
    bookingId: enriched.id,
    reason: 'ACCEPTED',
    attempt: enriched.dispatch?.attempt || 1
  });
  void emitBookingEvent(enriched, 'accepted');
  return enriched;
};

/**
 * Shared internal helper for rejecting or timing out an active PENDING offer and
 * atomically re-dispatching to the next eligible Driver (or terminating cleanly
 * with status REJECTED / dispatch.state = NO_DRIVER_AVAILABLE).
 */
const advanceOfferAfterDecline = async ({ bookingId, action, expectedDriverId = null, expectedAttempt = null, reason = undefined }) => {
  let session;
  let outcome = null;

  try {
    session = await mongoose.startSession();
    await session.withTransaction(async () => {
      const booking = await Booking.findById(bookingId).session(session);
      if (!booking) throw new ApiError(404, 'Booking not found');

      if (expectedDriverId && !sameId(booking.driver, expectedDriverId)) {
        throw new ApiError(404, 'Booking not found');
      }
      if (booking.status !== BOOKING_STATUS.PENDING) {
        if (action === 'TIMED_OUT') { outcome = { noop: true }; return; }
        throw new ApiError(409, `Booking cannot be rejected from status ${booking.status}`);
      }
      if (expectedAttempt != null && booking.dispatch?.attempt && booking.dispatch.attempt !== expectedAttempt) {
        outcome = { noop: true };
        return;
      }
      if (action === 'TIMED_OUT' && booking.dispatch?.expiresAt && new Date(booking.dispatch.expiresAt).getTime() > Date.now()) {
        outcome = { noop: true };
        return;
      }

      const previousDriverId = booking.driver;
      const previousAmbulanceId = booking.ambulance;
      const now = new Date();

      const rejectedIds = new Set((booking.dispatch?.rejectedDriverIds || []).map((id) => id.toString()));
      const timedOutIds = new Set((booking.dispatch?.timedOutDriverIds || []).map((id) => id.toString()));
      if (previousDriverId) {
        if (action === 'REJECTED') rejectedIds.add(previousDriverId.toString());
        if (action === 'TIMED_OUT') timedOutIds.add(previousDriverId.toString());
      }
      const excludedDriverIds = [...new Set([...rejectedIds, ...timedOutIds])];

      if (previousAmbulanceId) {
        await releaseAmbulance(previousAmbulanceId, session);
      }

const next = await findNextEligibleCandidate({
  bookingId: booking._id,
  requestedCategory: booking.requestedCategory,
        requiredFacilities: booking.requiredFacilities || [],
        pickup: booking.pickup,
        excludedDriverIds,
        excludedAmbulanceIds: previousAmbulanceId ? [previousAmbulanceId] : [],
        session
      });

      const historyEntries = [{
        driver: previousDriverId,
        ambulance: previousAmbulanceId,
        action,
        ...(reason ? { reason } : {}),
        at: now
      }];

      if (next) {
        const reserved = await Ambulance.findOneAndUpdate(
          {
            _id: next.ambulance._id,
            isActive: true,
            operationalStatus: AMBULANCE_OPERATIONAL_STATUS.READY,
            availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE
          },
          { $set: { availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.RESERVED } },
          { new: true, session, runValidators: true }
        );
        if (reserved) {
          const timeoutMs = getDispatchOfferTimeoutMs();
          const nextAttempt = (booking.dispatch?.attempt || 1) + 1;
          const expiresAt = new Date(now.getTime() + timeoutMs);
          historyEntries.push({
            driver: next.driver._id,
            ambulance: next.ambulance._id,
            action: 'OFFERED',
            at: now
          });

          booking.ambulance = next.ambulance._id;
          booking.driver = next.driver._id;
          booking.status = BOOKING_STATUS.PENDING;
          booking.dispatch = {
            state: 'OFFERING',
            currentDriver: next.driver._id,
            currentAmbulance: next.ambulance._id,
            offeredAt: now,
            expiresAt,
            attempt: nextAttempt,
            rejectedDriverIds: [...rejectedIds],
            timedOutDriverIds: [...timedOutIds],
            history: [...(booking.dispatch?.history || []), ...historyEntries]
          };
          await booking.save({ session });
          outcome = {
            noop: false,
            redispatched: true,
            previousDriverId: previousDriverId?.toString() || null,
            booking,
            nextAttempt,
            expiresAt
          };
          return;
        }
      }

      // No eligible backup Driver remains — terminate cleanly as REJECTED.
      historyEntries.push({ action: 'NO_DRIVER_AVAILABLE', reason: 'No eligible drivers available', at: now });
      booking.status = BOOKING_STATUS.REJECTED;
      booking.rejectedAt = now;
      booking.dispatch = {
        state: 'NO_DRIVER_AVAILABLE',
        currentDriver: undefined,
        currentAmbulance: undefined,
        offeredAt: booking.dispatch?.offeredAt,
        expiresAt: undefined,
        attempt: booking.dispatch?.attempt || 1,
        rejectedDriverIds: [...rejectedIds],
        timedOutDriverIds: [...timedOutIds],
        history: [...(booking.dispatch?.history || []), ...historyEntries]
      };
      await booking.save({ session });
      outcome = {
        noop: false,
        redispatched: false,
        previousDriverId: previousDriverId?.toString() || null,
        booking
      };
    });
  } finally {
    if (session) await session.endSession();
  }

  if (!outcome || outcome.noop) return null;

  cancelOfferTimeout(bookingId);
  const enriched = await enrichBookingResponse(toBookingProjection(outcome.booking));

  if (outcome.previousDriverId) {
    emitDispatchOfferClosed(outcome.previousDriverId, {
      bookingId: enriched.id,
      reason: action,
      attempt: (outcome.nextAttempt || (enriched.dispatch?.attempt || 1) + 1) - 1
    });
  }

  if (outcome.redispatched) {
    await emitOfferForBooking(enriched);
    scheduleOfferTimeout(enriched.id, outcome.nextAttempt, outcome.expiresAt);
    void emitDispatchStateToSubscribers(enriched, 'dispatch:redispatched', {
      previousAction: action
    });
    void emitBookingEvent(enriched, 'status');
  } else {
    void emitDispatchStateToSubscribers(enriched, 'dispatch:no_driver', {
      reason: action === 'TIMED_OUT' ? 'No eligible Driver responded in time' : 'No eligible Driver is currently available'
    });
    void emitBookingEvent(enriched, 'rejected');
  }

  return enriched;
};

export const rejectOffer = async (bookingId, user, reason) => {
  if (user.role !== USER_ROLES.DRIVER) {
    throw new ApiError(403, 'Only DRIVER accounts may reject booking offers');
  }
  const driver = await Driver.findOne({ user: user._id }).select('_id');
  if (!driver) throw new ApiError(403, 'Driver profile not found');
  return advanceOfferAfterDecline({
    bookingId,
    action: 'REJECTED',
    expectedDriverId: driver._id,
    reason
  });
};

export const handleOfferTimeout = async (bookingId, expectedAttempt) => advanceOfferAfterDecline({
  bookingId,
  action: 'TIMED_OUT',
  expectedAttempt,
  reason: 'Driver response timed out'
});

/**
 * Sweeps MongoDB for expired pending offers (survives restarts).
 */
export const processExpiredOffers = async () => {
  const expired = await Booking.find({
    status: BOOKING_STATUS.PENDING,
    'dispatch.state': 'OFFERING',
    'dispatch.expiresAt': { $lte: new Date() }
  }).select('_id dispatch.attempt').limit(25).lean();

  let processed = 0;
  for (const item of expired) {
    try {
      const result = await handleOfferTimeout(item._id.toString(), item.dispatch?.attempt);
      if (result) processed += 1;
    } catch {
      // Individual booking errors must not halt the sweep loop.
    }
  }
  return processed;
};

export default {
  getDispatchOfferTimeoutMs,
  buildInitialDispatch,
  cancelOfferTimeout,
  clearAllOfferTimers,
  enrichBookingResponse,
  toBookingProjection,
  emitOfferForBooking,
  scheduleOfferTimeout,
  acceptOffer,
  rejectOffer,
  handleOfferTimeout,
  processExpiredOffers
};
