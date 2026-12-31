import { body, checkExact, header, param, query } from 'express-validator';
import { AMBULANCE_CATEGORIES, AMBULANCE_FACILITIES, BOOKING_STATUSES } from '../utils/constants.js';

export const bookingCreateValidator = [
  body('ambulanceId').isMongoId(),
  body('destinationHospitalId').optional().isMongoId(),
  body('pickup').isObject(),
  body('pickup.description').isString().trim().isLength({ min: 3, max: 500 }),
  body('pickup.latitude').isFloat({ min: -90, max: 90 }).toFloat(),
  body('pickup.longitude').isFloat({ min: -180, max: 180 }).toFloat(),
  body('requestedCategory').isIn(AMBULANCE_CATEGORIES),
  body('requiredFacilities').optional().isArray({ max: AMBULANCE_FACILITIES.length }),
  body('requiredFacilities.*').isIn(AMBULANCE_FACILITIES),
  body('requiredFacilities').optional().custom((facilities) => new Set(facilities).size === facilities.length),
  header('Idempotency-Key').optional().isString().trim().isLength({ min: 1, max: 128 })
];
export const bookingCreateExact = checkExact(bookingCreateValidator, { locations: ['body'] });

export const bookingIdValidator = [param('bookingId').isMongoId()];
export const bookingIdExact = checkExact(bookingIdValidator, { locations: ['params'] });

export const bookingListValidator = [
  query('page').optional().isInt({ min: 1, max: 100000 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt()
];
export const bookingListExact = checkExact(bookingListValidator, { locations: ['query'] });

export const bookingStatusValidator = [body('status').isIn(BOOKING_STATUSES)];
export const bookingStatusExact = checkExact(bookingStatusValidator, { locations: ['body'] });

export const bookingCancelValidator = [body('reason').optional().isString().trim().isLength({ min: 1, max: 500 })];
export const bookingCancelExact = checkExact(bookingCancelValidator, { locations: ['body'] });
export const bookingEmptyBodyExact = checkExact([], { locations: ['body'] });
