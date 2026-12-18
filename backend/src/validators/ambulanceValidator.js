
import { body, query } from 'express-validator';
import mongoose from 'mongoose';
import {
  AMBULANCE_CATEGORIES,
  AMBULANCE_STATUSES
} from '../models/Ambulance.js';

// Validation for ambulance registration.
export const createAmbulanceValidator = [
  body('vehicleNumber')
    .trim()
    .notEmpty()
    .withMessage('Vehicle number is required')
    .isLength({ min: 5, max: 20 })
    .withMessage('Vehicle number must be between 5 and 20 characters')
    .matches(/^[A-Za-z0-9 -]+$/)
    .withMessage('Vehicle number contains invalid characters'),

  body('category')
    .notEmpty()
    .withMessage('Ambulance category is required')
    .isIn(Object.values(AMBULANCE_CATEGORIES))
    .withMessage('Invalid ambulance category'),

  body('hospital')
    .optional({ nullable: true, checkFalsy: true })
    .custom((value) => mongoose.isValidObjectId(value))
    .withMessage('Invalid hospital ID'),

  body('driver')
    .optional({ nullable: true, checkFalsy: true })
    .custom((value) => mongoose.isValidObjectId(value))
    .withMessage('Invalid driver ID'),

  body('facilities')
    .optional()
    .isArray()
    .withMessage('Facilities must be an array'),

  body('facilities.*')
    .optional()
    .isString()
    .withMessage('Each facility must be text')
    .trim()
    .notEmpty()
    .withMessage('Facility cannot be empty'),

  body('status')
    .optional()
    .isIn(Object.values(AMBULANCE_STATUSES))
    .withMessage('Invalid ambulance status'),

  body('location')
    .optional()
    .isObject()
    .withMessage('Location must be an object'),

  body('location.coordinates')
    .optional()
    .isArray({ min: 2, max: 2 })
    .withMessage('Location coordinates must contain longitude and latitude'),

  body('location.coordinates.*')
    .optional()
    .isFloat()
    .withMessage('Coordinates must be numbers')
];

// Validation for partial ambulance updates.
export const updateAmbulanceValidator = [
  body('vehicleNumber')
    .optional()
    .trim()
    .notEmpty()
    .withMessage('Vehicle number cannot be empty')
    .isLength({ min: 5, max: 20 })
    .withMessage('Vehicle number must be between 5 and 20 characters')
    .matches(/^[A-Za-z0-9 -]+$/)
    .withMessage('Vehicle number contains invalid characters'),

  body('category')
    .optional()
    .isIn(Object.values(AMBULANCE_CATEGORIES))
    .withMessage('Invalid ambulance category'),

  body('hospital')
    .optional({ nullable: true, checkFalsy: true })
    .custom((value) => mongoose.isValidObjectId(value))
    .withMessage('Invalid hospital ID'),

  body('driver')
    .optional({ nullable: true, checkFalsy: true })
    .custom((value) => mongoose.isValidObjectId(value))
    .withMessage('Invalid driver ID'),

  body('facilities')
    .optional()
    .isArray()
    .withMessage('Facilities must be an array'),

  body('facilities.*')
    .optional()
    .isString()
    .withMessage('Each facility must be text')
    .trim()
    .notEmpty()
    .withMessage('Facility cannot be empty'),

  body('location')
    .optional()
    .isObject()
    .withMessage('Location must be an object'),

  body('location.coordinates')
    .optional()
    .isArray({ min: 2, max: 2 })
    .withMessage('Location coordinates must contain longitude and latitude'),

  body('location.coordinates.*')
    .optional()
    .isFloat()
    .withMessage('Coordinates must be numbers')
];

// Validation for ambulance status updates.
export const updateAmbulanceStatusValidator = [
  body('status')
    .notEmpty()
    .withMessage('Ambulance status is required')
    .isIn(Object.values(AMBULANCE_STATUSES))
    .withMessage('Invalid ambulance status')
];

// Validation for the admin ambulance listing query.
export const ambulanceQueryValidator = [
  query('page')
    .optional()
    .isInt({ min: 1 })
    .withMessage('Page must be a positive integer')
    .toInt(),

  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be between 1 and 100')
    .toInt(),

  query('sortBy')
    .optional()
    .isIn(['createdAt', 'vehicleNumber', 'category', 'status'])
    .withMessage('Invalid sort field'),

  query('sortOrder')
    .optional()
    .isIn(['asc', 'desc'])
    .withMessage('Sort order must be asc or desc'),

  query('category')
    .optional()
    .isIn(Object.values(AMBULANCE_CATEGORIES))
    .withMessage('Invalid ambulance category'),

  query('status')
    .optional()
    .isIn(Object.values(AMBULANCE_STATUSES))
    .withMessage('Invalid ambulance status'),

  query('hospital')
    .optional()
    .custom((value) => mongoose.isValidObjectId(value))
    .withMessage('Invalid hospital ID')
];
// Validation for available ambulance search filters.

export const availableAmbulanceQueryValidator = [
  query('category')
    .optional()
    .notEmpty()
    .withMessage('Category cannot be empty')
    .isIn(Object.values(AMBULANCE_CATEGORIES))
    .withMessage('Invalid ambulance category'),

  query('hospital')
    .optional()
    .notEmpty()
    .withMessage('Hospital ID cannot be empty')
    .custom((value) => mongoose.isValidObjectId(value))
    .withMessage('Invalid hospital ID'),

  query('longitude')
    .optional()
    .notEmpty()
    .withMessage('Longitude cannot be empty')
    .isFloat({ min: -180, max: 180 })
    .withMessage('Longitude must be between -180 and 180')
    .toFloat(),

  query('latitude')
    .optional()
    .notEmpty()
    .withMessage('Latitude cannot be empty')
    .isFloat({ min: -90, max: 90 })
    .withMessage('Latitude must be between -90 and 90')
    .toFloat(),

  query()
    .custom((value, { req }) => {
      const hasLongitude = req.query.longitude !== undefined;
      const hasLatitude = req.query.latitude !== undefined;

      if (hasLongitude !== hasLatitude) {
        throw new Error(
          'Longitude and latitude must be provided together'
        );
      }

      return true;
    }),

  query('maxDistance')
    .optional()
    .notEmpty()
    .withMessage('Maximum distance cannot be empty')
    .isFloat({ gt: 0 })
    .withMessage('Maximum distance must be a positive number')
    .toFloat()
    .custom((value, { req }) => {
      if (
        value !== undefined &&
        (req.query.longitude === undefined ||
          req.query.latitude === undefined)
      ) {
        throw new Error(
          'Longitude and latitude are required when using maximum distance'
        );
      }

      return true;
    })
];
