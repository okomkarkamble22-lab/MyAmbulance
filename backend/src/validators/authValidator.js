import { body } from 'express-validator';

const email = body('email').trim().isEmail().withMessage('A valid email is required').normalizeEmail();
const loginIdentifier = body('email').trim().custom((value) => {
  const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  const isPhone = /^(?=.*\d)[0-9+ ()-]{7,20}$/.test(value);
  return isEmail || isPhone;
}).withMessage('Enter a valid email address or mobile number').customSanitizer((value) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) ? value.toLowerCase() : value.trim()
);
const password = body('password').isString().isLength({ min: 8, max: 128 }).withMessage('Password must be 8 to 128 characters');

export const registerValidator = [
  body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Name must be 2 to 100 characters'),
  email,
  body('phone').optional({ values: 'falsy' }).isString().trim().matches(/^(?=.*\d)[0-9+ ()-]{7,20}$/).withMessage('Phone must use 7 to 20 characters and contain a digit'),
  password
];

export const loginValidator = [
  loginIdentifier,
  body('password').isString().notEmpty().withMessage('Password is required'),
  body('accountType').optional().isIn(['USER', 'DRIVER', 'ADMIN']).withMessage('Invalid account type')
];
export const forgotPasswordValidator = [email];
export const resetPasswordValidator = [body('token').isString().trim().matches(/^[a-f0-9]{64}$/i).withMessage('A valid reset token is required'), password];
export const verifyEmailValidator = [body('token').isString().trim().matches(/^[a-f0-9]{64}$/i).withMessage('A valid verification token is required')];
export const resendVerificationValidator = [email];

export default { registerValidator, loginValidator, forgotPasswordValidator, resetPasswordValidator, verifyEmailValidator, resendVerificationValidator };
