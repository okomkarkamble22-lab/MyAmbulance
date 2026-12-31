import mongoose from 'mongoose';
import Ambulance from './Ambulance.js';
import Driver from './Driver.js';
import Booking from './Booking.js';
import { LOCATION_TYPE_POINT, LOCATION_TYPES } from '../utils/constants.js';

const coordinatesValidator = (coordinates) => Array.isArray(coordinates)
  && coordinates.length === 2
  && Number.isFinite(coordinates[0])
  && Number.isFinite(coordinates[1])
  && coordinates[0] >= -180 && coordinates[0] <= 180
  && coordinates[1] >= -90 && coordinates[1] <= 90;

const pointSchema = new mongoose.Schema({
  type: { type: String, enum: LOCATION_TYPES, default: LOCATION_TYPE_POINT, required: true },
  // GeoJSON coordinate order is longitude, latitude.
  coordinates: {
    type: [Number],
    required: true,
    validate: { validator: coordinatesValidator, message: 'Coordinates must be [longitude, latitude] in valid ranges' }
  }
}, { _id: false });

const locationSchema = new mongoose.Schema({
  source: { type: String, enum: ['GPS', 'DEMO'], default: 'GPS' },
  ambulance: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Ambulance',
    required: true,
    validate: {
      validator: async (ambulanceId) => Boolean(await Ambulance.exists({ _id: ambulanceId })),
      message: 'Location must reference an existing Ambulance'
    }
  },
  driver: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Driver',
    required: true,
    validate: {
      validator: async (driverId) => Boolean(await Driver.exists({ _id: driverId })),
      message: 'Location must reference an existing Driver profile'
    }
  },
  booking: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Booking',
    validate: {
      validator: async (bookingId) => !bookingId || Boolean(await Booking.exists({ _id: bookingId })),
      message: 'Location Booking does not exist'
    }
  },
  accuracy: { type: Number, min: 0, max: 10000 },
  heading: { type: Number, min: 0, max: 360 },
  speed: { type: Number, min: 0, max: 1000 },
  location: { type: pointSchema, required: true },
  recordedAt: { type: Date, required: true, default: Date.now }
}, { timestamps: true });

locationSchema.index({ location: '2dsphere' }, { name: 'location_geo' });
locationSchema.index({ ambulance: 1, recordedAt: -1 }, { name: 'location_ambulance_recent' });
locationSchema.index({ ambulance: 1, recordedAt: -1, _id: -1 }, { name: 'location_latest_by_ambulance' });
locationSchema.index({ booking: 1, recordedAt: -1 }, { name: 'location_booking_recent' });

export default mongoose.models.Location || mongoose.model('Location', locationSchema);
