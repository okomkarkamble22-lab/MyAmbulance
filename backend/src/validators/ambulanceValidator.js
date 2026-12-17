
import { body } from 'express-validator';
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
