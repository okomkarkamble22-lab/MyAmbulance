import mongoose from 'mongoose';
import Hospital from './Hospital.js';
import Driver from './Driver.js';
import {
  AMBULANCE_CATEGORIES as AMBULANCE_CATEGORY_VALUES,
  AMBULANCE_FACILITIES,
  AMBULANCE_OPERATIONAL_STATUS,
  AMBULANCE_OPERATIONAL_STATUSES,
  AMBULANCE_AVAILABILITY_STATUS,
  AMBULANCE_AVAILABILITY_STATUSES
} from '../utils/constants.js';

// Named compatibility exports for older integrations. The persisted schema
// continues to use the canonical values from utils/constants.js.
export const AMBULANCE_CATEGORIES = Object.freeze({
  BLS: 'BLS',
  ALS: 'ALS',
  ICU: 'ICU',
  NEONATAL: 'NEONATAL'
});
export const AMBULANCE_STATUSES = Object.freeze({
  AVAILABLE: 'AVAILABLE',
  ON_TRIP: 'ON_TRIP',
  MAINTENANCE: 'MAINTENANCE'
});

const ambulanceSchema = new mongoose.Schema({
  registrationNumber: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    minlength: 3,
    maxlength: 32
  },
  hospital: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Hospital',
    required: true,
    validate: {
      validator: async (hospitalId) => Boolean(await Hospital.exists({ _id: hospitalId })),
      message: 'Ambulance must reference an existing Hospital'
    }
  },
  assignedDriver: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Driver',
    validate: {
      validator: async (driverId) => !driverId || Boolean(await Driver.exists({ _id: driverId })),
      message: 'Assigned Driver does not exist'
    }
  },
  category: { type: String, enum: AMBULANCE_CATEGORY_VALUES, required: true },
  vehicleModel: {
    type: String,
    trim: true,
    maxlength: 100
  },
  manufacturer: {
    type: String,
    trim: true,
    maxlength: 100
  },
  manufacturingYear: {
    type: Number,
    min: 1900,
    validate: {
      validator: (year) =>
        Number.isInteger(year) &&
        year <= new Date().getFullYear(),
      message: 'Manufacturing year must be an integer and cannot be in the future'
    }
  },
  seatingCapacity: {
    type: Number,
    min: 1,
    validate: {
      validator: Number.isInteger,
      message: 'Seating capacity must be an integer'
    }
  },
  facilities: {
    type: [{ type: String, enum: AMBULANCE_FACILITIES }],
    default: [],
    validate: {
      validator: (facilities) => new Set(facilities).size === facilities.length,
      message: 'Ambulance facilities must not contain duplicates'
    }
  },
  operationalStatus: { type: String, enum: AMBULANCE_OPERATIONAL_STATUSES, default: AMBULANCE_OPERATIONAL_STATUS.OUT_OF_SERVICE, required: true },
  availabilityStatus: { type: String, enum: AMBULANCE_AVAILABILITY_STATUSES, default: AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE, required: true },
  isActive: { type: Boolean, default: false, required: true },
  description: { type: String, trim: true, maxlength: 1000 }
}, { timestamps: true });

ambulanceSchema.pre('validate', function enforceAvailabilityCombination() {
  const canBeBooked = this.isActive && this.operationalStatus === AMBULANCE_OPERATIONAL_STATUS.READY;
  if (!canBeBooked && this.availabilityStatus !== AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE) {
    this.invalidate('availabilityStatus', 'Only active, READY ambulances may be AVAILABLE or RESERVED');
  }
});

ambulanceSchema.index({ registrationNumber: 1 }, { unique: true, name: 'ambulance_registration_unique' });
ambulanceSchema.index({ assignedDriver: 1 }, { unique: true, sparse: true, name: 'ambulance_driver_unique' });
ambulanceSchema.index({ hospital: 1, isActive: 1, availabilityStatus: 1 }, { name: 'ambulance_hospital_availability' });
ambulanceSchema.index({ category: 1, operationalStatus: 1, availabilityStatus: 1, isActive: 1 }, { name: 'ambulance_search_filters' });

export default mongoose.models.Ambulance || mongoose.model('Ambulance', ambulanceSchema);
