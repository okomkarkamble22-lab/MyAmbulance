import { Router } from 'express';
import authController from '../controllers/authController.js';
import { forgotPasswordValidator, loginValidator, registerValidator, registerExact, registerDriverValidator, registerDriverExact, registerHospitalValidator, registerHospitalExact, resetPasswordValidator, verifyEmailValidator, resendVerificationValidator } from '../validators/authValidator.js';
import validateMiddleware from '../middleware/validateMiddleware.js';
import asyncHandler from '../utils/asyncHandler.js';
import authMiddleware from '../middleware/authMiddleware.js';
import { forgotPasswordRateLimiter, loginRateLimiter, registrationRateLimiter, resetPasswordRateLimiter, verificationRateLimiter, verifyEmailRateLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();
router.post('/register', registrationRateLimiter, registerValidator, registerExact, validateMiddleware, asyncHandler(authController.register));
router.post('/register/driver', registrationRateLimiter, registerDriverValidator, registerDriverExact, validateMiddleware, asyncHandler(authController.registerDriver));
router.post('/register/hospital', registrationRateLimiter, registerHospitalValidator, registerHospitalExact, validateMiddleware, asyncHandler(authController.registerHospital));
router.post('/login', loginRateLimiter, loginValidator, validateMiddleware, asyncHandler(authController.login));
router.post('/logout', asyncHandler(authController.logout));
router.get('/me', authMiddleware, asyncHandler(authController.me));
router.post('/forgot-password', forgotPasswordRateLimiter, forgotPasswordValidator, validateMiddleware, asyncHandler(authController.forgotPassword));
router.post('/reset-password', resetPasswordRateLimiter, resetPasswordValidator, validateMiddleware, asyncHandler(authController.resetPassword));
router.post('/verify-email', verifyEmailRateLimiter, verifyEmailValidator, validateMiddleware, asyncHandler(authController.verifyEmail));
router.post('/resend-verification', verificationRateLimiter, resendVerificationValidator, validateMiddleware, asyncHandler(authController.resendVerification));

export default router;
