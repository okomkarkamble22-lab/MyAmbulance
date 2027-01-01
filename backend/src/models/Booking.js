import crypto from 'crypto';
import mongoose from 'mongoose';
import User from './User.js';
import Hospital from './Hospital.js';
import Ambulance from './Ambulance.js';
import Driver from './Driver.js';
import {
  ACTIVE_BOOKING_STATUSES,
  AMBULANCE_CATEGORIES,
  AMBULANCE_FACILITIES,
  BOOKING_STATUS,
  BOOKING_STATUSES,
  LOCATION_TYPE_POINT,
  LOCATION_TYPES
} from '../utils/constants.js';

const coordinatesValidator = (coordinates) => Array.isArray(coordinates)
  && coordinates.length === 2
  && Number.isFinite(coordinates[0])
  && Number.isFinite(coordinates[1])
  && coordinates[0] >= -180 && coordinates[0] <= 180
  && coordinates[1] >= -90 && coordinates[1] <= 90;

const pointSchema = new mongoose.Schema({
  type: { type: String, enum: LOCATION_TYPES, default: LOCATION_TYPE_POINT, required: true },
  // GeoJSON order is [longitude, latitude].
  coordinates: {
    type: [Number],
    required: true,
    validate: { validator: coordinatesValidator, message: 'Coordinates must be [longitude, latitude] in valid ranges' }
  }
}, { _id: false });

const pickupSchema = new mongoose.Schema({
  description: { type: String, required: true, trim: true, minlength: 3, maxlength: 500 },
  location: { type: pointSchema, required: true }
}, { _id: false });

const cancellationSchema = new mongoose.Schema({
  by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  reason: { type: String, trim: true, maxlength: 500 },
  at: Date
}, { _id: false });

const dispatchHistorySchema = new mongoose.Schema({
  driver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver' },
  ambulance: { type: mongoose.Schema.Types.ObjectId, ref: 'Ambulance' },
  action: {
    type: String,
    enum: ['OFFERED', 'ACCEPTED', 'REJECTED', 'TIMED_OUT', 'NO_DRIVER_AVAILABLE', 'CANCELLED'],
    required: true
  },
  reason: { type: String, trim: true, maxlength: 500 },
  at: { type: Date, default: Date.now, required: true }
}, { _id: false });

const dispatchSchema = new mongoose.Schema({
  state: {
    type: String,
    enum: ['OFFERING', 'ACCEPTED', 'NO_DRIVER_AVAILABLE', 'CANCELLED'],
    default: 'OFFERING'
  },
  currentDriver: { type: mongoose.Schema.Types.ObjectId, ref: 'Driver' },
  currentAmbulance: { type: mongoose.Schema.Types.ObjectId, ref: 'Ambulance' },
  offeredAt: Date,
  expiresAt: Date,
  attempt: { type: Number, default: 0, min: 0 },
  rejectedDriverIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Driver' }], default: [] },
  timedOutDriverIds: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Driver' }], default: [] },
  history: { type: [dispatchHistorySchema], default: [] }
}, { _id: false });

const bookingSchema = new mongoose.Schema({
  bookingReference: {
    type: String,
    required: true,
    default: () => `MA-${crypto.randomBytes(6).toString('hex').toUpperCase()}`,
    trim: true,
    maxlength: 32
  },
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    validate: {
      validator: async (userId) => Boolean(await User.exists({ _id: userId })),
      message: 'Booking must reference an existing User'
    }
  },
  ambulance: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Ambulance',
    required: true,
    validate: {
      validator: async (ambulanceId) => Boolean(await Ambulance.exists({ _id: ambulanceId })),
      message: 'Booking must reference an existing Ambulance'
    }
  },
  driver: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Driver',
    validate: {
      validator: async (driverId) => !driverId || Boolean(await Driver.exists({ _id: driverId })),
      message: 'Booking Driver does not exist'
    }
  },
      destinationHospital: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Hospital',
    required: false,
    validate: {
      validator: async (hospitalId) =>
        !hospitalId || Boolean(await Hospital.exists({ _id: hospitalId })),
      message: 'Booking must reference an existing destination Hospital'
    }
  },
  pickup: { type: pickupSchema, required: true },
  requestedCategory: { type: String, enum: AMBULANCE_CATEGORIES, required: true },
  requiredFacilities: {
    type: [{ type: String, enum: AMBULANCE_FACILITIES }],
    default: [],
    validate: {
      validator: (facilities) => new Set(facilities).size === facilities.length,
      message: 'Required facilities must not contain duplicates'
    }
  },
  status: { type: String, enum: BOOKING_STATUSES, default: BOOKING_STATUS.PENDING, required: true },
  dispatch: { type: dispatchSchema },
  cancellation: { type: cancellationSchema },
  acceptedAt: Date,
  rejectedAt: Date,
  arrivedAt: Date,
  startedAt: Date,
  completedAt: Date,
  cancelledAt: Date,
  estimatedDistance: { type: Number, min: 0 },
  actualDistance: { type: Number, min: 0 },
  pricePerKm: { type: Number, min: 0, default: 30 },
  estimatedFare: { type: Number, min: 0 },
  finalFare: { type: Number, min: 0 },
  fareCalculatedAt: Date,
  simulation: {
    mode: { type: String, enum: ['REAL', 'SIMULATED'] },
    status: { type: String, enum: ['NOT_STARTED', 'RUNNING', 'PAUSED', 'COMPLETED'] },
    currentRoute: { type: [[Number]], default: undefined },
    routeDistances: { type: [Number], default: undefined },
    currentRouteIndex: { type: Number, min: 0, default: 0 },
    totalRouteDistance: { type: Number, min: 0 },
    distanceTravelled: { type: Number, min: 0, default: 0 },
    remainingDistance: { type: Number, min: 0 },
    simulationStartedAt: Date,
    simulationPausedAt: Date,
    simulationCompletedAt: Date,
    lastUpdatedAt: Date
  },
  idempotencyKey: { type: String, trim: true, minlength: 1, maxlength: 128, select: false },
  // Derived reservation key. The unique sparse index permits one active
  // booking per Ambulance; terminal bookings clear it in the validate hook.
  activeAmbulance: { type: mongoose.Schema.Types.ObjectId, ref: 'Ambulance', select: false }
}, { timestamps: true });

bookingSchema.pre('validate', function setActiveAmbulanceReservation() {
  if (ACTIVE_BOOKING_STATUSES.includes(this.status)) {
    this.activeAmbulance = this.ambulance;
  } else {
    this.activeAmbulance = undefined;
  }
});

bookingSchema.index({ bookingReference: 1 }, { unique: true, name: 'booking_reference_unique' });
bookingSchema.index({ activeAmbulance: 1 }, { unique: true, sparse: true, name: 'one_active_booking_per_ambulance' });
bookingSchema.index({ user: 1, createdAt: -1 }, { name: 'booking_user_history' });
bookingSchema.index({ ambulance: 1, createdAt: -1 }, { name: 'booking_ambulance_lookup' });
bookingSchema.index({ status: 1, createdAt: 1 }, { name: 'booking_status_queue' });
bookingSchema.index(
  { user: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: 'string' } }, name: 'booking_idempotency_unique' }
);

export default mongoose.models.Booking || mongoose.model('Booking', bookingSchema);
