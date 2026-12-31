import mongoose from 'mongoose';
import User, { USER_ROLES } from './User.js';
import {
  DRIVER_EMPLOYMENT_STATUS,
  DRIVER_EMPLOYMENT_STATUSES,
  DRIVER_LICENCE_STATUS,
  DRIVER_LICENCE_STATUSES
} from '../utils/constants.js';

const driverSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    select: false,
    validate: {
      validator: async (userId) => Boolean(await User.exists({ _id: userId, role: USER_ROLES.DRIVER })),
      message: 'Driver profile must reference an existing DRIVER User'
    }
  },
  displayName: { type: String, required: true, trim: true, minlength: 2, maxlength: 100 },
  profileImage: { type: String, trim: true, maxlength: 2048 },
  licenceVerificationStatus: { type: String, enum: DRIVER_LICENCE_STATUSES, default: DRIVER_LICENCE_STATUS.NOT_SUBMITTED, required: true, select: false },
  experienceYears: { type: Number, min: 0, max: 70 },
  // A Driver is assigned to at most one Ambulance. Assignment services must
  // maintain this inverse reference with Ambulance.assignedDriver atomically.
  assignedAmbulance: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Ambulance',
    validate: {
validator: async function (ambulanceId) {
  if (!ambulanceId) return true;

  const { default: Ambulance } = await import('./Ambulance.js');

  const session = typeof this.getOptions === 'function'
    ? this.getOptions().session
    : this.$session?.();

  const query = Ambulance.exists({ _id: ambulanceId });

  if (session) query.session(session);

  return Boolean(await query);
},
      message: 'Assigned Ambulance does not exist'
    }
  },
  employmentStatus: { type: String, enum: DRIVER_EMPLOYMENT_STATUSES, default: DRIVER_EMPLOYMENT_STATUS.INACTIVE, required: true }
}, { timestamps: true });

driverSchema.index({ user: 1 }, { unique: true, name: 'driver_user_unique' });
driverSchema.index({ assignedAmbulance: 1 }, { unique: true, sparse: true, name: 'driver_ambulance_unique' });
driverSchema.index({ employmentStatus: 1, licenceVerificationStatus: 1 }, { name: 'driver_operational_lookup' });

export default mongoose.models.Driver || mongoose.model('Driver', driverSchema);
