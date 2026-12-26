import { Router } from 'express';
import { param } from 'express-validator';
import authMiddleware from '../middleware/authMiddleware.js';
import roleMiddleware from '../middleware/roleMiddleware.js';
import validateMiddleware from '../middleware/validateMiddleware.js';
import asyncHandler from '../utils/asyncHandler.js';
import { USER_ROLES } from '../models/User.js';
import trackingController from '../controllers/trackingController.js';
import { locationValidator } from '../validators/trackingValidator.js';

const router = Router();
router.get('/bookings/:bookingId/location', authMiddleware, roleMiddleware(USER_ROLES.PATIENT, USER_ROLES.DRIVER, USER_ROLES.HOSPITAL, USER_ROLES.ADMIN), [param('bookingId').isMongoId()], validateMiddleware, asyncHandler(trackingController.getBookingLocation));
router.post('/location', authMiddleware, roleMiddleware(USER_ROLES.DRIVER), locationValidator, validateMiddleware, asyncHandler(trackingController.recordLocation));

export default router;
