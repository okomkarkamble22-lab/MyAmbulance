
import { Router } from 'express';
import authMiddleware from '../middleware/authMiddleware.js';
import roleMiddleware from '../middleware/roleMiddleware.js';
import validateMiddleware from '../middleware/validateMiddleware.js';
import ambulanceController from '../controllers/ambulanceController.js';

import {
  createAmbulanceValidator,
  updateAmbulanceValidator,
  updateAmbulanceStatusValidator,
  ambulanceQueryValidator,
  availableAmbulanceQueryValidator
} from '../validators/ambulanceValidator.js';
import asyncHandler from '../utils/asyncHandler.js';

const router = Router();

// Public ambulance search.
router.get(
  '/available',
  availableAmbulanceQueryValidator,
  validateMiddleware,
  asyncHandler(ambulanceController.getAvailableAmbulances)
);

// Public ambulance details.
router.get(
  '/:id',
  asyncHandler(ambulanceController.getAmbulanceById)
);

// All remaining routes require authentication.
router.use(authMiddleware);

// Admin-only ambulance management.
router.use(roleMiddleware('ADMIN'));

// Register a new ambulance.
router.post(
  '/',
  createAmbulanceValidator,
  validateMiddleware,
  asyncHandler(ambulanceController.registerAmbulance)
);

// Retrieve all ambulances.
router.get(
  '/',
  ambulanceQueryValidator,
  validateMiddleware,
  asyncHandler(ambulanceController.getAllAmbulances)
);
// Update ambulance information.
router.patch(
  '/:id',
  updateAmbulanceValidator,
  validateMiddleware,
  asyncHandler(ambulanceController.updateAmbulance)
);

// Update ambulance status.
router.patch(
  '/:id/status',
  updateAmbulanceStatusValidator,
  validateMiddleware,
  asyncHandler(ambulanceController.updateAmbulanceStatus)
);

// Deactivate an ambulance.
router.delete(
  '/:id',
  asyncHandler(ambulanceController.deactivateAmbulance)
);

export default router;
