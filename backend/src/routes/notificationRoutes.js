import { Router } from 'express';
import { param, query, checkExact } from 'express-validator';
import authMiddleware from '../middleware/authMiddleware.js';
import validateMiddleware from '../middleware/validateMiddleware.js';
import asyncHandler from '../utils/asyncHandler.js';
import notificationController from '../controllers/notificationController.js';

const router = Router();
router.use(authMiddleware);
router.get('/', [query('page').optional().isInt({ min: 1 }).toInt(), query('limit').optional().isInt({ min: 1, max: 100 }).toInt(), checkExact(['page', 'limit'].map((field) => query(field).optional()), { locations: ['query'] })], validateMiddleware, asyncHandler(notificationController.list));
router.patch('/:notificationId/read', [param('notificationId').isMongoId(), checkExact([], { locations: ['body'] })], validateMiddleware, asyncHandler(notificationController.read));
export default router;
