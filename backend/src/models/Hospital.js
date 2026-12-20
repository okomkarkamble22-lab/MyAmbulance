import mongoose from 'mongoose';
import User, { USER_ROLES } from './User.js';
import { HOSPITAL_APPROVAL_STATUS, HOSPITAL_APPROVAL_STATUSES } from '../utils/constants.js';

const hospitalSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true, minlength: 2, maxlength: 160 },
  ownerUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    select: false,
    validate: {
      validator: async (userId) => Boolean(await User.exists({ _id: userId, role: USER_ROLES.HOSPITAL })),
      message: 'Hospital owner must reference an existing HOSPITAL User'
    }
  },
  description: { type: String, trim: true, maxlength: 2000 },
  address: { type: String, required: true, trim: true, maxlength: 300 },
  city: { type: String, required: true, trim: true, maxlength: 100 },
  state: { type: String, required: true, trim: true, maxlength: 100 },
  postalCode: { type: String, required: true, trim: true, maxlength: 20 },
  contactPhone: { type: String, required: true, trim: true, maxlength: 25 },
  // This is explicitly public business contact data, not the owner's User.email.
  publicEmail: {
    type: String,
    trim: true,
    lowercase: true,
    maxlength: 254,
    match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, 'Public email must be valid']
  },
  latitude: { type: Number, required: true, min: -90, max: 90 },
  longitude: { type: Number, required: true, min: -180, max: 180 },
  services: {
    type: [{ type: String, trim: true, minlength: 1, maxlength: 100 }],
    default: [],
    validate: {
      validator: (services) => new Set(services).size === services.length && services.length <= 100,
      message: 'Services must be unique and contain no more than 100 entries'
    }
  },
  approvalStatus: { type: String, enum: HOSPITAL_APPROVAL_STATUSES, default: HOSPITAL_APPROVAL_STATUS.PENDING, required: true },
  isActive: { type: Boolean, default: true, required: true },
  approvedAt: Date
}, { timestamps: true });

// Same facility cannot be registered twice, including case-only variations.
hospitalSchema.index(
  { name: 1, address: 1, city: 1, state: 1, postalCode: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 }, name: 'hospital_facility_unique' }
);
hospitalSchema.index({ approvalStatus: 1, isActive: 1, city: 1 }, { name: 'hospital_public_search' });
hospitalSchema.index({ name: 1, city: 1 }, { collation: { locale: 'en', strength: 2 }, name: 'hospital_name_city_search' });
// The ownership policy permits one Hospital per HOSPITAL account. This index
// also closes the race between concurrent registration requests.
hospitalSchema.index({ ownerUser: 1 }, { unique: true, name: 'hospital_owner_unique' });

export default mongoose.models.Hospital || mongoose.model('Hospital', hospitalSchema);
