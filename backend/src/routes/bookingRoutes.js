import { Router } from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import roleMiddleware from '../middleware/roleMiddleware.js';
import originProtection from '../middleware/originProtection.js';
import validateMiddleware from '../middleware/validateMiddleware.js';
import asyncHandler from '../utils/asyncHandler.js';
import { USER_ROLES } from '../models/User.js';
import bookingController from '../controllers/bookingController.js';
import {
  bookingCancelExact,
  bookingCancelValidator,
  bookingCreateExact,
  bookingCreateValidator,
  bookingEmptyBodyExact,
  bookingIdExact,
  bookingIdValidator,
  bookingListExact,
  bookingListValidator,
  bookingStatusExact,
  bookingStatusValidator
} from '../validators/bookingValidator.js';

const router = Router();
router.post('/', originProtection, authMiddleware, roleMiddleware(USER_ROLES.PATIENT), bookingCreateValidator, bookingCreateExact, validateMiddleware, asyncHandler(bookingController.createBooking));
router.get('/', authMiddleware, roleMiddleware(USER_ROLES.PATIENT, USER_ROLES.DRIVER, USER_ROLES.HOSPITAL, USER_ROLES.ADMIN), bookingListValidator, bookingListExact, validateMiddleware, asyncHandler(bookingController.listBookings));
router.get('/:bookingId', authMiddleware, roleMiddleware(USER_ROLES.PATIENT, USER_ROLES.DRIVER, USER_ROLES.HOSPITAL, USER_ROLES.ADMIN), bookingIdValidator, bookingIdExact, validateMiddleware, asyncHandler(bookingController.getBooking));
router.patch('/:bookingId/accept', originProtection, authMiddleware, roleMiddleware(USER_ROLES.DRIVER), bookingIdValidator, bookingIdExact, bookingEmptyBodyExact, validateMiddleware, asyncHandler(bookingController.acceptBooking));
router.patch('/:bookingId/reject', originProtection, authMiddleware, roleMiddleware(USER_ROLES.DRIVER), bookingIdValidator, bookingIdExact, bookingCancelValidator, bookingCancelExact, validateMiddleware, asyncHandler(bookingController.rejectBooking));
router.patch('/:bookingId/status', originProtection, authMiddleware, roleMiddleware(USER_ROLES.DRIVER, USER_ROLES.HOSPITAL, USER_ROLES.ADMIN), bookingIdValidator, bookingIdExact, bookingStatusValidator, bookingStatusExact, validateMiddleware, asyncHandler(bookingController.updateBookingStatus));
router.patch('/:bookingId/cancel', originProtection, authMiddleware, roleMiddleware(USER_ROLES.PATIENT, USER_ROLES.ADMIN), bookingIdValidator, bookingIdExact, bookingCancelValidator, bookingCancelExact, validateMiddleware, asyncHandler(bookingController.cancelBooking));

export default router;
