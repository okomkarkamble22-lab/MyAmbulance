// Configures a baseline API rate limit.
import rateLimit from 'express-rate-limit';

const isProduction = process.env.NODE_ENV === 'production';

const apiRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: isProduction ? 300 : 1000,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests. Please wait a moment and try again.' }
});

const createAuthLimiter = (windowMs, limit, message) => rateLimit({
  windowMs,
  limit,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message }
});

export const loginRateLimiter = createAuthLimiter(15 * 60 * 1000, 10, 'Too many sign-in attempts. Please try again in 15 minutes.');
export const registrationRateLimiter = createAuthLimiter(60 * 60 * 1000, 5, 'Too many account creation attempts. Please try again later.');
export const forgotPasswordRateLimiter = createAuthLimiter(15 * 60 * 1000, 5, 'Too many password reset requests. Please try again in 15 minutes.');
export const resetPasswordRateLimiter = createAuthLimiter(15 * 60 * 1000, 10, 'Too many password reset attempts. Please request a new reset link later.');

export const verificationRateLimiter = createAuthLimiter(
  15 * 60 * 1000,
  5,
  'Too many verification requests. Please try again later.'
);

export const verifyEmailRateLimiter = createAuthLimiter(15 * 60 * 1000, 10, 'Too many verification attempts. Please try again later.');

export default apiRateLimiter;
