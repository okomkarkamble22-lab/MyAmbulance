import { Router } from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import roleMiddleware from '../middleware/roleMiddleware.js';
import validateMiddleware from '../middleware/validateMiddleware.js';
import asyncHandler from '../utils/asyncHandler.js';
import { body, checkExact } from 'express-validator';
import { USER_ROLES } from '../models/User.js';
import driverController from '../controllers/driverController.js';

const router = Router();
const profileValidator = [
  body('displayName').optional().isString().trim().isLength({ min: 2, max: 100 }),
  body('profileImage').optional().isURL(),
  body('experienceYears').optional().isInt({ min: 0, max: 70 }).toInt(),
  checkExact(['displayName', 'profileImage', 'experienceYears'].map((field) => body(field).optional()), { locations: ['body'] })
];

router.get('/assignable', authMiddleware, roleMiddleware(USER_ROLES.HOSPITAL, USER_ROLES.ADMIN), asyncHandler(driverController.listAssignable));
router.use(authMiddleware, roleMiddleware(USER_ROLES.DRIVER));
router.get('/me', asyncHandler(driverController.getProfile));
router.patch('/me', profileValidator, validateMiddleware, asyncHandler(driverController.updateProfile));

export default router;
