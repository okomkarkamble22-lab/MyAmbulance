
import mongoose from 'mongoose';

export const AMBULANCE_CATEGORIES = Object.freeze({
  BASIC: 'BASIC',
  BLS: 'BLS',
  ALS: 'ALS',
  ICU: 'ICU'
});

export const AMBULANCE_STATUSES = Object.freeze({
  AVAILABLE: 'AVAILABLE',
  BOOKED: 'BOOKED',
  ON_TRIP: 'ON_TRIP',
  MAINTENANCE: 'MAINTENANCE'
});

const ambulanceSchema = new mongoose.Schema(
  {
    vehicleNumber: {
      type: String,
      required: [true, 'Vehicle number is required'],
      unique: true,
      uppercase: true,
      trim: true,
      index: true
    },

    category: {
      type: String,
      enum: Object.values(AMBULANCE_CATEGORIES),
      required: [true, 'Ambulance category is required']
    },

    hospital: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Hospital',
      default: null
    },

    driver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null
    },

    facilities: {
      type: [String],
      default: []
    },

    status: {
      type: String,
      enum: Object.values(AMBULANCE_STATUSES),
      default: AMBULANCE_STATUSES.AVAILABLE,
      required: true
    },

      location: {
        type: new mongoose.Schema(
        {
          type: {
            type: String,
            enum: ['Point'],
            default: 'Point'
          },
          coordinates: {
            type: [Number],
            required: true,
            validate: {
              validator: (coordinates) => {
                if (!Array.isArray(coordinates) || coordinates.length !== 2) {
                  return false;
                }

                const [longitude, latitude] = coordinates;

                return (
                  Number.isFinite(longitude) &&
                  Number.isFinite(latitude) &&
                  longitude >= -180 &&
                  longitude <= 180 &&
                  latitude >= -90 &&
                  latitude <= 90
                );
              },
              message: 'Coordinates must contain valid longitude and latitude'
            }
          }
        },
        { _id: false }
      ),
      default: undefined
    },
    isActive: {
      type: Boolean,
      default: true
    }
  },
  {
    timestamps: true
  }
);
// Geospatial index for ambulance location searches.
ambulanceSchema.index({ location: '2dsphere' });

// Index for filtering active ambulances by status.
ambulanceSchema.index({ status: 1, isActive: 1 });

// Index for hospital-based ambulance searches.
ambulanceSchema.index({ hospital: 1 });

const Ambulance = mongoose.model('Ambulance', ambulanceSchema);

export default Ambulance;
