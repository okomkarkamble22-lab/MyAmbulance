import Booking from '../models/Booking.js';
import Driver from '../models/Driver.js';
import Location from '../models/Location.js';
import Ambulance from '../models/Ambulance.js';
import Hospital from '../models/Hospital.js';
import environment from '../config/environment.js';
import ApiError from '../utils/ApiError.js';
import {
  ACTIVE_BOOKING_STATUSES,
  AMBULANCE_AVAILABILITY_STATUS,
  AMBULANCE_OPERATIONAL_STATUS,
  DRIVER_EMPLOYMENT_STATUS,
  DRIVER_LICENCE_STATUS,
  HOSPITAL_APPROVAL_STATUS,
  LOCATION_REPORTING_STATUSES
} from '../utils/constants.js';
export const getLocationStaleAfterMs = () => environment.locationStaleAfterMs;

const getAccessibleBooking = async (bookingId, user) => {
  const booking = await Booking.findById(bookingId);
  if (!booking) throw new ApiError(404, 'Booking not found');
  if (user.role === 'ADMIN' || (user.role === 'PATIENT' && booking.user?.toString() === user._id.toString())) return booking;
  if (user.role === 'DRIVER') {
    const driver = await Driver.findOne({ user: user._id });
    if (driver && booking.driver?.toString() === driver._id.toString()) return booking;
  }
  if (user.role === 'HOSPITAL') {
    const ambulance = await Ambulance.findById(booking.ambulance).select('hospital');
    const owned = await Hospital.exists({ ownerUser: user._id, _id: { $in: [ambulance?.hospital, booking.destinationHospital] } });
    if (owned) return booking;
  }
  throw new ApiError(404, 'Booking not found');
};

const serializeLocation = (location) => ({
  latitude: location.location.coordinates[1],
  longitude: location.location.coordinates[0],
  accuracy: location.accuracy,
  heading: location.heading,
  speed: location.speed,
  recordedAt: location.recordedAt
});

export const getBookingLocation = async (bookingId, user) => {
  const booking = await getAccessibleBooking(bookingId, user);
  const location = await Location.findOne({ booking: booking._id }).sort({ recordedAt: -1, _id: -1 });
  if (!location) return { location: null };
  return {
    location: {
      ...serializeLocation(location),
      isStale: Date.now() - new Date(location.recordedAt).getTime() > getLocationStaleAfterMs()
    }
  };
};

export const recordLocation = async (user, input) => {
  const driver = await Driver.findOne({ user: user._id }).select('+assignedAmbulance +licenceVerificationStatus');
  if (!driver || driver.employmentStatus !== DRIVER_EMPLOYMENT_STATUS.ACTIVE || driver.licenceVerificationStatus !== DRIVER_LICENCE_STATUS.VERIFIED
    || !driver.assignedAmbulance || driver.assignedAmbulance.toString() !== input.ambulanceId) {
    throw new ApiError(403, 'You may only report the location of your assigned Ambulance');
  }
  let booking;
  if (input.bookingId) {
    booking = await getAccessibleBooking(input.bookingId, user);
    if (booking.ambulance?.toString() !== input.ambulanceId) {
      throw new ApiError(403, 'You may only report a location for a booking using your assigned Ambulance');
    }
    if (!LOCATION_REPORTING_STATUSES.includes(booking.status)) {
      throw new ApiError(409, 'Location can only be reported for an accepted, arrived, or in-progress trip');
    }
  } else {
    const ambulance = await Ambulance.findOne({
      _id: driver.assignedAmbulance,
      assignedDriver: driver._id,
      isActive: true,
      operationalStatus: AMBULANCE_OPERATIONAL_STATUS.READY,
      availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE
    }).select('hospital');

    if (!ambulance) {
      throw new ApiError(409, 'Your assigned Ambulance must be active, ready, and available to share pre-dispatch location');
    }

    const approvedHospital = await Hospital.exists({
      _id: ambulance.hospital,
      isActive: true,
      approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
    });

    if (!approvedHospital) {
      throw new ApiError(409, 'Your Ambulance operator hospital must be active and approved');
    }

    const activeBooking = await Booking.exists({
      $or: [
        { driver: driver._id },
        { ambulance: ambulance._id }
      ],
      status: { $in: ACTIVE_BOOKING_STATUSES }
    });

    if (activeBooking) {
      throw new ApiError(409, 'Pre-dispatch location sharing is unavailable while you have an active booking');
    }
  }
  const serverTimestamp = new Date();
  const location = await Location.create({
    ambulance: input.ambulanceId,
    driver: driver._id,
    booking: booking?._id,
    ...(input.accuracy !== undefined ? { accuracy: input.accuracy } : {}),
    ...(input.heading !== undefined ? { heading: input.heading } : {}),
    ...(input.speed !== undefined ? { speed: input.speed } : {}),
    location: { type: 'Point', coordinates: [input.longitude, input.latitude] },
    recordedAt: serverTimestamp
  });
  return { location: serializeLocation(location) };
};

export default { getBookingLocation, recordLocation, getLocationStaleAfterMs };
