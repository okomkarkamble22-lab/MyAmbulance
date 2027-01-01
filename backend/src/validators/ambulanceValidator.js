import { body, checkExact, param, query } from 'express-validator';
import {
  AMBULANCE_AVAILABILITY_STATUSES,
  AMBULANCE_CATEGORIES,
  AMBULANCE_OPERATIONAL_STATUSES,
  AMBULANCE_FACILITIES
} from '../utils/constants.js';

const optionalString = (field, max) => body(field).optional().isString().trim().isLength({ min: 1, max });
const facilities = (field) => body(field).optional().isArray({ max: AMBULANCE_FACILITIES.length });
const facilityValues = (field) => body(`${field}.*`).isIn(AMBULANCE_FACILITIES);

export const ambulanceCreateValidator = [
  body('registrationNumber').isString().trim().matches(/^[A-Za-z0-9 -]{3,32}$/),
  body('hospitalId').isMongoId(),
  body('assignedDriver').optional({ nullable: true }).isMongoId(),
 body('category').isIn(AMBULANCE_CATEGORIES),
optionalString('vehicleModel', 100),
optionalString('manufacturer', 100),
body('manufacturingYear').optional().isInt({
  min: 1900,
  max: new Date().getFullYear()
}).toInt(),
body('seatingCapacity').optional().isInt({ min: 1 }).toInt(),
  body('facilities').optional().isArray({ max: AMBULANCE_FACILITIES.length }),
  facilityValues('facilities'),
  body('description').optional().isString().trim().isLength({ max: 1000 })
];
export const ambulanceCreateExact = checkExact(ambulanceCreateValidator, { locations: ['body'] });

export const ambulanceListValidator = [
  query('category').optional().isIn(AMBULANCE_CATEGORIES),
query('registrationNumber').optional().isString().trim()
  .matches(/^[A-Za-z0-9 -]{1,32}$/),
  query('facility').optional().custom((value) => {
    const values = Array.isArray(value) ? value : [value];
    return values.every((facility) => AMBULANCE_FACILITIES.includes(facility));
  }),
  query('hospitalId').optional().isMongoId(),
  query('operationalStatus').optional().isIn(AMBULANCE_OPERATIONAL_STATUSES),
  query('availabilityStatus').optional().isIn(AMBULANCE_AVAILABILITY_STATUSES),
  query('isActive').optional().isBoolean().toBoolean(),
  query('page').optional().isInt({ min: 1, max: 100000 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt()
];

// Backwards-compatible names retained for consumers of the original public
// ambulance API. New routes use the explicit list/search validators above.
export const ambulanceQueryValidator = [
  query('page').optional().isInt({ min: 1, max: 100000 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt(),
  query('sortBy').optional().isIn(['createdAt', 'vehicleNumber', 'registrationNumber', 'category', 'status', 'operationalStatus']),
  query('sortOrder').optional().isIn(['asc', 'desc']),
  query('category').optional().isIn(AMBULANCE_CATEGORIES),
  query('status').optional().isIn(['AVAILABLE', 'ON_TRIP', 'MAINTENANCE']),
  query('hospital').optional().isMongoId()
];

export const availableAmbulanceQueryValidator = [
  query().custom((_, { req }) => {
    const hasLongitude = req.query.longitude !== undefined;
    const hasLatitude = req.query.latitude !== undefined;
    if (hasLongitude !== hasLatitude) throw new Error('longitude and latitude must be provided together');
    if (req.query.maxDistance !== undefined && !hasLongitude) throw new Error('coordinates are required with maxDistance');
    return true;
  }),
  query('category').optional().isIn(AMBULANCE_CATEGORIES),
  query('hospital').optional().isMongoId(),
  query('longitude').optional().isFloat({ min: -180, max: 180 }).toFloat(),
  query('latitude').optional().isFloat({ min: -90, max: 90 }).toFloat(),
  query('maxDistance').optional().isFloat({ gt: 0 }).toFloat()
];

export const ambulanceSearchValidator = [
  query('latitude').isFloat({ min: -90, max: 90 }).toFloat(),
  query('longitude').isFloat({ min: -180, max: 180 }).toFloat(),
  query('radiusKm').optional().isFloat({ min: 1, max: 100 }).toFloat(),
  query('category').optional().isIn(AMBULANCE_CATEGORIES),
  query('facility').optional().custom((value) => {
    const values = Array.isArray(value) ? value : [value];
    return values.length <= AMBULANCE_FACILITIES.length && values.every((facility) => AMBULANCE_FACILITIES.includes(facility));
  }),
  query('hospitalId').optional().isMongoId(),
  query('page').optional().isInt({ min: 1, max: 100000 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt()
];
export const ambulanceSearchExact = checkExact(ambulanceSearchValidator, { locations: ['query'] });
export const ambulanceListExact = checkExact(ambulanceListValidator, { locations: ['query'] });

export const ambulanceIdValidator = [param('ambulanceId').isMongoId()];
export const ambulanceIdExact = checkExact(ambulanceIdValidator, { locations: ['params'] });

export const ambulanceUpdateValidator = [
  body('registrationNumber').optional().isString().trim().matches(/^[A-Za-z0-9 -]{3,32}$/),
  body('hospitalId').optional().isMongoId(),
  body('assignedDriver').optional({ nullable: true }).isMongoId(),
  body('category').optional().isIn(AMBULANCE_CATEGORIES),
optionalString('vehicleModel', 100),
optionalString('manufacturer', 100),
body('manufacturingYear').optional().isInt({
  min: 1900,
  max: new Date().getFullYear()
}).toInt(),
body('seatingCapacity').optional().isInt({ min: 1 }).toInt(),
  facilities('facilities'),
  facilityValues('facilities'),
  optionalString('description', 1000)
];
export const ambulanceUpdateExact = checkExact(ambulanceUpdateValidator, { locations: ['body'] });

export const ambulanceStatusValidator = [body('operationalStatus').isIn(AMBULANCE_OPERATIONAL_STATUSES)];
export const ambulanceStatusExact = checkExact(ambulanceStatusValidator, { locations: ['body'] });
export const ambulanceAvailabilityValidator = [body('availabilityStatus').isIn(AMBULANCE_AVAILABILITY_STATUSES)];
export const ambulanceAvailabilityExact = checkExact(ambulanceAvailabilityValidator, { locations: ['body'] });
export const ambulanceEmptyBodyExact = checkExact([], { locations: ['body'] });
