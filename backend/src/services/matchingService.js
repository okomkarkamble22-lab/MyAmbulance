
import Ambulance from '../models/Ambulance.js';
import Booking from '../models/Booking.js';
import Driver from '../models/Driver.js';
import Hospital from '../models/Hospital.js';
import Location from '../models/Location.js';
import User from '../models/User.js';
import environment from '../config/environment.js';
import { isDriverOnline } from '../sockets/driverPresence.js';
import calculateDistance from '../utils/calculateDistance.js';
import {
  ACTIVE_BOOKING_STATUSES,
  AMBULANCE_AVAILABILITY_STATUS,
  AMBULANCE_OPERATIONAL_STATUS,
  DRIVER_EMPLOYMENT_STATUS,
  DRIVER_LICENCE_STATUS,
  HOSPITAL_APPROVAL_STATUS
} from '../utils/constants.js';

const coordsOf = (pickup) => {
  const coords = pickup?.location?.coordinates;
  if (!Array.isArray(coords) || coords.length !== 2) return null;

  const [longitude, latitude] = coords;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  return { latitude, longitude };
};

const coordsFromLocation = (location) => {
  const coords = location?.location?.coordinates;
  if (!Array.isArray(coords) || coords.length !== 2) return null;

  const [longitude, latitude] = coords;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;

  return { latitude, longitude };
};

/**
 * Finds the nearest eligible Ambulance + Driver pair for a pending booking.
 * Candidates must be online, operational, available, verified, and have
 * a fresh GPS location. Drivers and ambulances with another active booking
 * are excluded.
 */
export const findNextEligibleCandidate = async ({
  bookingId,
  requestedCategory,
  requiredFacilities = [],
  pickup,
  excludedDriverIds = [],
  excludedAmbulanceIds = [],
  session = null
}) => {
  const pickupPoint = coordsOf(pickup);
  if (!pickupPoint) return null;

  const excludedDrivers = excludedDriverIds.map((id) => id.toString());
  const excludedAmbulances = excludedAmbulanceIds.map((id) => id.toString());

  const hospitalQuery = Hospital.find({
    isActive: true,
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  }).select('_id');

  if (session) hospitalQuery.session(session);

  const approvedHospitals = await hospitalQuery;
  if (!approvedHospitals.length) return null;

  const ambulanceCriteria = {
    isActive: true,
    operationalStatus: AMBULANCE_OPERATIONAL_STATUS.READY,
    availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE,
    category: requestedCategory,
    hospital: { $in: approvedHospitals.map((hospital) => hospital._id) },
    assignedDriver: { $exists: true, $ne: null }
  };

  if (requiredFacilities.length) {
    ambulanceCriteria.facilities = { $all: requiredFacilities };
  }

  if (excludedAmbulances.length) {
    ambulanceCriteria._id = { $nin: excludedAmbulances };
  }

  const ambulanceQuery = Ambulance.find(ambulanceCriteria);
  if (session) ambulanceQuery.session(session);

  const candidates = await ambulanceQuery;
  if (!candidates.length) return null;

  const ranked = [];
  const staleAfterMs = environment.locationStaleAfterMs;

  for (const ambulance of candidates) {
    const driverId = ambulance.assignedDriver;
    if (!driverId || excludedDrivers.includes(driverId.toString())) continue;

    if (!isDriverOnline(driverId.toString())) continue;

    const driverQuery = Driver.findById(driverId)
      .select('+user +licenceVerificationStatus +assignedAmbulance');

    if (session) driverQuery.session(session);

    const driver = await driverQuery;

    if (!driver
      || driver.employmentStatus !== DRIVER_EMPLOYMENT_STATUS.ACTIVE
      || driver.licenceVerificationStatus !== DRIVER_LICENCE_STATUS.VERIFIED
      || !driver.assignedAmbulance
      || driver.assignedAmbulance.toString() !== ambulance._id.toString()) {
      continue;
    }

    const userQuery = User.findById(driver.user).select('isActive isVerified');
    if (session) userQuery.session(session);

    const driverUser = await userQuery;
    if (!driverUser?.isActive || !driverUser.isVerified) continue;

    const activeBookingCriteria = {
      status: { $in: ACTIVE_BOOKING_STATUSES },
      $or: [
        { driver: driver._id },
        { ambulance: ambulance._id }
      ]
    };

    if (bookingId) {
      activeBookingCriteria._id = { $ne: bookingId };
    }

    const activeBookingQuery = Booking.exists(activeBookingCriteria);
    if (session) activeBookingQuery.session(session);

    if (await activeBookingQuery) continue;

    const locationQuery = Location.findOne({
      ambulance: ambulance._id
    })
      .sort({ recordedAt: -1, _id: -1 })
      .select('location recordedAt');

    if (session) locationQuery.session(session);

    const latestLocation = await locationQuery;
    if (!latestLocation?.recordedAt) continue;

    const locationAgeMs = Date.now() - new Date(latestLocation.recordedAt).getTime();

    if (!Number.isFinite(locationAgeMs)
      || locationAgeMs < 0
      || locationAgeMs > staleAfterMs) {
      continue;
    }

    const ambulancePoint = coordsFromLocation(latestLocation);
    if (!ambulancePoint) continue;

    const distanceKm = calculateDistance(pickupPoint, ambulancePoint);
    if (!Number.isFinite(distanceKm)) continue;

    ranked.push({
      ambulance,
      driver,
      distanceKm
    });
  }

  if (!ranked.length) return null;

  ranked.sort((a, b) => a.distanceKm - b.distanceKm);

  const best = ranked[0];

  return {
    ambulance: best.ambulance,
    driver: best.driver,
    distanceKm: best.distanceKm
  };
};

export default { findNextEligibleCandidate };
