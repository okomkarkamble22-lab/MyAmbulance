import { body, checkExact, param, query } from 'express-validator';
import { USER_ROLES } from '../models/User.js';
import { HOSPITAL_APPROVAL_STATUSES } from '../utils/constants.js';

const phonePattern = /^\+?[0-9][0-9 ()-]{5,23}$/;
const text = (field, max) => body(field).isString().trim().isLength({ min: 1, max });
const optionalText = (field, max) => body(field).optional().isString().trim().isLength({ min: 1, max });
const coordinates = (field, min, max) => body(field).isFloat({ min, max }).toFloat();
const optionalCoordinates = (field, min, max) => body(field).optional().isFloat({ min, max }).toFloat();

export const hospitalCreateValidator = [
  text('name', 160),
  body('ownerUser').optional().isMongoId().bail().custom((ownerUser, { req }) => {
    if (req.user?.role !== USER_ROLES.ADMIN) throw new Error('Only ADMIN may specify a Hospital owner');
    return true;
  }),
  body('description').optional().isString().trim().isLength({ max: 2000 }),
  text('address', 300), text('city', 100), text('state', 100), text('postalCode', 20),
  body('contactPhone').isString().trim().matches(phonePattern),
  body('publicEmail').optional().isEmail().normalizeEmail(),
  coordinates('latitude', -90, 90), coordinates('longitude', -180, 180),
  body('services').optional().isArray({ max: 100 }),
  body('services.*').isString().trim().isLength({ min: 1, max: 100 })
];
export const hospitalCreateExact = checkExact(hospitalCreateValidator, { locations: ['body'] });

export const hospitalListValidator = [
  query('name').optional().isString().trim().isLength({ min: 1, max: 160 }),
  query('city').optional().isString().trim().isLength({ min: 1, max: 100 }),
  query('latitude').optional().isFloat({ min: -90, max: 90 }).toFloat().bail().custom((_, { req }) => req.query.longitude !== undefined),
  query('longitude').optional().isFloat({ min: -180, max: 180 }).toFloat().bail().custom((_, { req }) => req.query.latitude !== undefined),
  query('approvalStatus').optional().isIn(HOSPITAL_APPROVAL_STATUSES),
  query('isActive').optional().isBoolean().toBoolean(),
  query('page').optional().isInt({ min: 1, max: 100000 }).toInt(),
  query('limit').optional().isInt({ min: 1, max: 100 }).toInt()
];
export const hospitalListExact = checkExact(hospitalListValidator, { locations: ['query'] });

export const hospitalIdValidator = [param('hospitalId').isMongoId()];
export const hospitalIdExact = checkExact(hospitalIdValidator, { locations: ['params'] });

export const hospitalUpdateValidator = [
  optionalText('name', 160),
  body('description').optional().isString().trim().isLength({ max: 2000 }),
  optionalText('address', 300), optionalText('city', 100), optionalText('state', 100), optionalText('postalCode', 20),
  body('contactPhone').optional().isString().trim().matches(phonePattern),
  body('publicEmail').optional().isEmail().normalizeEmail(),
  optionalCoordinates('latitude', -90, 90), optionalCoordinates('longitude', -180, 180),
  body('services').optional().isArray({ max: 100 }),
  body('services.*').isString().trim().isLength({ min: 1, max: 100 }),
  body('isActive').optional().isBoolean().toBoolean()
];
export const hospitalUpdateExact = checkExact(hospitalUpdateValidator, { locations: ['body'] });

export const hospitalApprovalValidator = [body('approvalStatus').isIn(HOSPITAL_APPROVAL_STATUSES)];
export const hospitalApprovalExact = checkExact(hospitalApprovalValidator, { locations: ['body'] });
