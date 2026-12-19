import { Router } from 'express';
import authMiddleware, { optionalAuthMiddleware } from '../middleware/authMiddleware.js';
import roleMiddleware from '../middleware/roleMiddleware.js';
import originProtection from '../middleware/originProtection.js';
import validateMiddleware from '../middleware/validateMiddleware.js';
import asyncHandler from '../utils/asyncHandler.js';
import { USER_ROLES } from '../models/User.js';
import hospitalController from '../controllers/hospitalController.js';
import {
  hospitalApprovalExact,
  hospitalApprovalValidator,
  hospitalCreateExact,
  hospitalCreateValidator,
  hospitalIdExact,
  hospitalIdValidator,
  hospitalListExact,
  hospitalListValidator,
  hospitalUpdateExact,
  hospitalUpdateValidator
} from '../validators/hospitalValidator.js';

const router = Router();

router.get('/', optionalAuthMiddleware, hospitalListValidator, hospitalListExact, validateMiddleware, asyncHandler(hospitalController.listHospitals));
router.post('/', originProtection, authMiddleware, roleMiddleware(USER_ROLES.HOSPITAL, USER_ROLES.ADMIN), hospitalCreateValidator, hospitalCreateExact, validateMiddleware, asyncHandler(hospitalController.createHospital));
router.patch('/:hospitalId/approval', originProtection, authMiddleware, roleMiddleware(USER_ROLES.ADMIN), hospitalIdValidator, hospitalIdExact, hospitalApprovalValidator, hospitalApprovalExact, validateMiddleware, asyncHandler(hospitalController.updateHospitalApproval));
router.get('/:hospitalId', optionalAuthMiddleware, hospitalIdValidator, hospitalIdExact, validateMiddleware, asyncHandler(hospitalController.getHospital));
router.patch('/:hospitalId', originProtection, authMiddleware, roleMiddleware(USER_ROLES.HOSPITAL, USER_ROLES.ADMIN), hospitalIdValidator, hospitalIdExact, hospitalUpdateValidator, hospitalUpdateExact, validateMiddleware, asyncHandler(hospitalController.updateHospital));

export default router;
