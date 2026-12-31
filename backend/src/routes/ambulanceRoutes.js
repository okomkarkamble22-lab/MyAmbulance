import { Router } from 'express';
import authMiddleware, { optionalAuthMiddleware } from '../middleware/authMiddleware.js';
import roleMiddleware from '../middleware/roleMiddleware.js';
import originProtection from '../middleware/originProtection.js';
import validateMiddleware from '../middleware/validateMiddleware.js';
import asyncHandler from '../utils/asyncHandler.js';
import { USER_ROLES } from '../models/User.js';
import ambulanceController from '../controllers/ambulanceController.js';
import {
  ambulanceAvailabilityExact,
  ambulanceAvailabilityValidator,
  ambulanceCreateExact,
  ambulanceCreateValidator,
  ambulanceEmptyBodyExact,
  ambulanceIdExact,
  ambulanceIdValidator,
  ambulanceListExact,
  ambulanceListValidator,
  ambulanceSearchExact,
  ambulanceSearchValidator,
  availableAmbulanceQueryValidator,
  ambulanceStatusExact,
  ambulanceStatusValidator,
  ambulanceUpdateExact,
  ambulanceUpdateValidator
} from '../validators/ambulanceValidator.js';

const router = Router();
const managers = roleMiddleware(USER_ROLES.HOSPITAL, USER_ROLES.ADMIN);

router.get('/', optionalAuthMiddleware, ambulanceListValidator, ambulanceListExact, validateMiddleware, asyncHandler(ambulanceController.listAmbulances));
router.get('/search', ambulanceSearchValidator, ambulanceSearchExact, validateMiddleware, asyncHandler(ambulanceController.searchNearbyAmbulances));
router.get('/available', availableAmbulanceQueryValidator, validateMiddleware, asyncHandler(ambulanceController.getAvailableAmbulances));
router.post('/', originProtection, authMiddleware, managers, ambulanceCreateValidator, ambulanceCreateExact, validateMiddleware, asyncHandler(ambulanceController.createAmbulance));
router.patch('/:ambulanceId/status', originProtection, authMiddleware, managers, ambulanceIdValidator, ambulanceIdExact, ambulanceStatusValidator, ambulanceStatusExact, validateMiddleware, asyncHandler(ambulanceController.updateOperationalStatus));
router.patch('/:ambulanceId/availability', originProtection, authMiddleware, roleMiddleware(USER_ROLES.HOSPITAL, USER_ROLES.ADMIN, USER_ROLES.DRIVER), ambulanceIdValidator, ambulanceIdExact, ambulanceAvailabilityValidator, ambulanceAvailabilityExact, validateMiddleware, asyncHandler(ambulanceController.updateAvailability));
router.delete('/:ambulanceId', originProtection, authMiddleware, managers, ambulanceIdValidator, ambulanceIdExact, ambulanceEmptyBodyExact, validateMiddleware, asyncHandler(ambulanceController.deactivateAmbulance));
router.get('/:ambulanceId', optionalAuthMiddleware, ambulanceIdValidator, ambulanceIdExact, validateMiddleware, asyncHandler(ambulanceController.getAmbulance));
router.patch('/:ambulanceId', originProtection, authMiddleware, managers, ambulanceIdValidator, ambulanceIdExact, ambulanceUpdateValidator, ambulanceUpdateExact, validateMiddleware, asyncHandler(ambulanceController.updateAmbulance));

router.patch('/:ambulanceId/activate', originProtection, authMiddleware, managers, ambulanceIdValidator, ambulanceIdExact, ambulanceEmptyBodyExact, validateMiddleware, asyncHandler(ambulanceController.activateAmbulance));

router.delete('/:ambulanceId/permanent', originProtection, authMiddleware, roleMiddleware(USER_ROLES.ADMIN), ambulanceIdValidator, ambulanceIdExact, ambulanceEmptyBodyExact, validateMiddleware, asyncHandler(ambulanceController.deleteAmbulance));

export default router;
