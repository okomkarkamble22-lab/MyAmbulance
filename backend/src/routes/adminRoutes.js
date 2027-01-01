import { Router } from 'express';
import { body, checkExact, param } from 'express-validator';
import authMiddleware from '../middleware/authMiddleware.js';
import roleMiddleware from '../middleware/roleMiddleware.js';
import validateMiddleware from '../middleware/validateMiddleware.js';
import asyncHandler from '../utils/asyncHandler.js';
import { USER_ROLES } from '../models/User.js';
import { DRIVER_EMPLOYMENT_STATUSES, DRIVER_LICENCE_STATUSES } from '../utils/constants.js';
import adminController from '../controllers/adminController.js';

const router = Router();
const driverVerificationValidator = [
  param('driverId').isMongoId(),
  body('licenceVerificationStatus').optional().isIn(DRIVER_LICENCE_STATUSES),
  body('employmentStatus').optional().isIn(DRIVER_EMPLOYMENT_STATUSES),
  body('registrationStatus').optional().isIn(['PENDING', 'APPROVED', 'REJECTED']),
  body('rejectionReason').optional().isString().trim().isLength({ max: 1000 }),
  body('correctionRequest').optional().isString().trim().isLength({ max: 1000 }),
  checkExact(['licenceVerificationStatus', 'employmentStatus', 'registrationStatus', 'rejectionReason', 'correctionRequest'].map((field) => body(field).optional()), { locations: ['body'] })
];

router.use(authMiddleware, roleMiddleware(USER_ROLES.ADMIN));
router.get('/overview', asyncHandler(adminController.overview));
router.get('/users', asyncHandler(adminController.users));
router.get('/drivers', asyncHandler(adminController.drivers));
router.patch('/drivers/:driverId/verification', driverVerificationValidator, validateMiddleware, asyncHandler(adminController.verifyDriver));
router.patch('/users/:userId/status', [
  param('userId').isMongoId(),
  body('isActive').optional().isBoolean().toBoolean(),
  body('isVerified').optional().isBoolean().toBoolean(),
  checkExact(['isActive', 'isVerified'].map((field) => body(field).optional()), { locations: ['body'] })
], validateMiddleware, asyncHandler(adminController.updateUserStatus));

export default router;
