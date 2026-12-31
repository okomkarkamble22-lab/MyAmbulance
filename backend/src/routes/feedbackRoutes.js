import { Router } from 'express';
import { body, checkExact } from 'express-validator';
import authMiddleware from '../middleware/authMiddleware.js';
import roleMiddleware from '../middleware/roleMiddleware.js';
import validateMiddleware from '../middleware/validateMiddleware.js';
import asyncHandler from '../utils/asyncHandler.js';
import { USER_ROLES } from '../models/User.js';
import feedbackController from '../controllers/feedbackController.js';

const router = Router();
router.use(authMiddleware, roleMiddleware(USER_ROLES.PATIENT));
const createValidator = [body('bookingId').isMongoId(), body('rating').isInt({ min: 1, max: 5 }).toInt(), body('comment').optional().isString().trim().isLength({ max: 1000 }), checkExact(['bookingId', 'rating', 'comment'].map((field) => body(field).optional()), { locations: ['body'] })];
router.post('/', createValidator, validateMiddleware, asyncHandler(feedbackController.create));
router.get('/mine', asyncHandler(feedbackController.mine));
export default router;
