import Ambulance from '../models/Ambulance.js';
import Driver from '../models/Driver.js';
import Hospital from '../models/Hospital.js';
import Location from '../models/Location.js';
import User from '../models/User.js';
import calculateDistance from '../utils/calculateDistance.js';
import {
  AMBULANCE_AVAILABILITY_STATUS,
  AMBULANCE_OPERATIONAL_STATUS,
  DRIVER_EMPLOYMENT_STATUS,
  DRIVER_LICENCE_STATUS,
  HOSPITAL_APPROVAL_STATUS
} from '../utils/constants.js';

const coordsOf = (pickup) => {
  const coords = pickup?.location?.coordinates;
  if (!Array.isArray(coords) || coords.length !== 2) return null;
  return { latitude: coords[1], longitude: coords[0] };
};

/**
 * Finds the nearest eligible backup Ambulance + Driver pair for a pending booking,
 * excluding Drivers who have already rejected or timed out on this booking.
 */
export const findNextEligibleCandidate = async ({
  requestedCategory,
  requiredFacilities = [],
  pickup,
  excludedDriverIds = [],
  excludedAmbulanceIds = [],
  session = null
}) => {
  const excludedDrivers = excludedDriverIds.map((id) => id.toString());
  const excludedAmbulances = excludedAmbulanceIds.map((id) => id.toString());

  const hospitalQuery = Hospital.find({
    isActive: true,
    approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
  }).select('_id latitude longitude');
  if (session) hospitalQuery.session(session);
  const approvedHospitals = await hospitalQuery;
  if (!approvedHospitals.length) return null;

  const hospitalById = new Map(approvedHospitals.map((h) => [h._id.toString(), h]));
  const ambulanceCriteria = {
    isActive: true,
    operationalStatus: AMBULANCE_OPERATIONAL_STATUS.READY,
    availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE,
    category: requestedCategory,
    hospital: { $in: approvedHospitals.map((h) => h._id) },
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

  const pickupPoint = coordsOf(pickup);
  const ranked = [];

  for (const ambulance of candidates) {
    const driverId = ambulance.assignedDriver;
    if (!driverId || excludedDrivers.includes(driverId.toString())) continue;

    const driverQuery = Driver.findById(driverId).select('+user +licenceVerificationStatus +assignedAmbulance');
    if (session) driverQuery.session(session);
    const driver = await driverQuery;
    if (!driver
      || driver.employmentStatus !== DRIVER_EMPLOYMENT_STATUS.ACTIVE
      || driver.licenceVerificationStatus !== DRIVER_LICENCE_STATUS.VERIFIED) {
      continue;
    }

    const userQuery = User.findById(driver.user).select('isActive isVerified');
    if (session) userQuery.session(session);
    const driverUser = await userQuery;
    if (!driverUser?.isActive || !driverUser.isVerified) continue;

    // Prefer latest recorded ambulance GPS; fall back to operator hospital coordinates.
    let distanceKm = null;
    if (pickupPoint) {
      const locQuery = Location.findOne({ ambulance: ambulance._id }).sort({ recordedAt: -1, _id: -1 }).select('location');
      if (session) locQuery.session(session);
      const latestLoc = await locQuery;
      const point = latestLoc?.location?.coordinates?.length === 2
        ? { latitude: latestLoc.location.coordinates[1], longitude: latestLoc.location.coordinates[0] }
        : hospitalById.get(ambulance.hospital.toString());
      distanceKm = point ? calculateDistance(pickupPoint, point) : null;
    }

    ranked.push({
      ambulance,
      driver,
      distanceKm: distanceKm ?? Number.POSITIVE_INFINITY
    });
  }

  if (!ranked.length) return null;
  ranked.sort((a, b) => a.distanceKm - b.distanceKm);
  const best = ranked[0];
  return {
    ambulance: best.ambulance,
    driver: best.driver,
    distanceKm: Number.isFinite(best.distanceKm) ? best.distanceKm : null
  };
};

export default { findNextEligibleCandidate };
