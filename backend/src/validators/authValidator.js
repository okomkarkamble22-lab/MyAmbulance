import { body, checkExact } from 'express-validator';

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
export const registerExact = checkExact(registerValidator, { locations: ['body'] });

const registrationAccountFields = [
  body('name').trim().isLength({ min: 2, max: 100 }),
  email,
  body('phone').optional({ values: 'falsy' }).isString().trim().matches(/^(?=.*\d)[0-9+ ()-]{7,20}$/),
  password
];

export const registerDriverValidator = [
  ...registrationAccountFields,
  body('displayName').optional().isString().trim().isLength({ min: 2, max: 100 }),
  body('alternatePhone').optional({ values: 'falsy' }).isString().trim().matches(/^(?=.*\d)[0-9+ ()-]{7,20}$/),
  body('dateOfBirth').optional().isISO8601().toDate(),
  body('residentialAddress').optional().isString().trim().isLength({ max: 500 }),
  body('city').optional().isString().trim().isLength({ max: 100 }),
  body('state').optional().isString().trim().isLength({ max: 100 }),
  body('postalCode').optional().isString().trim().isLength({ max: 20 }),
  body('aadhaarNumber').optional().isString().trim().isLength({ min: 4, max: 20 }),
  body('panNumber').optional().isString().trim().isLength({ min: 4, max: 20 }),
  body('licenceNumber').optional().isString().trim().isLength({ min: 4, max: 40 }),
  body('licenceExpiryDate').optional().isISO8601().toDate(),
  body('licenceIssuingState').optional().isString().trim().isLength({ max: 100 }),
  body('vehicleRegistrationNumber').optional().isString().trim().isLength({ min: 3, max: 32 }),
  body('vehicleCategory').optional().isIn(['BLS', 'ALS', 'ICU', 'NEONATAL']),
  body('vehicleModel').optional().isString().trim().isLength({ max: 100 }),
  body('vehicleManufacturer').optional().isString().trim().isLength({ max: 100 }),
  body('vehicleManufacturingYear').optional().isInt({ min: 1900, max: 2100 }).toInt(),
  body('insuranceExpiryDate').optional().isISO8601().toDate(),
  body('experienceYears').optional().isInt({ min: 0, max: 70 }).toInt(),
  body('emergencyContactName').optional().isString().trim().isLength({ max: 100 }),
  body('emergencyContactPhone').optional().isString().trim().matches(/^(?=.*\d)[0-9+ ()-]{7,20}$/),
  body('documents').optional().isArray({ max: 30 }),
  body('documents.*.kind').optional().isString().trim().isLength({ max: 60 }),
  body('documents.*.fileName').optional().isString().trim().isLength({ max: 255 }),
  body('documents.*.mimeType').optional().isString().trim().isLength({ max: 100 }),
  body('documents.*.size').optional().isInt({ min: 0, max: 10 * 1024 * 1024 }).toInt()
];
export const registerDriverExact = checkExact(registerDriverValidator, { locations: ['body'] });

export const registerHospitalValidator = [
  ...registrationAccountFields,
  body('hospitalName').isString().trim().isLength({ min: 2, max: 160 }),
  body('address').isString().trim().isLength({ min: 1, max: 300 }),
  body('city').isString().trim().isLength({ min: 1, max: 100 }),
  body('state').isString().trim().isLength({ min: 1, max: 100 }),
  body('postalCode').isString().trim().isLength({ min: 1, max: 20 }),
  body('contactPhone').isString().trim().matches(/^\+?[0-9][0-9 ()-]{5,23}$/),
  body('publicEmail').optional().isEmail().normalizeEmail(),
  body('latitude').isFloat({ min: -90, max: 90 }).toFloat(),
  body('longitude').isFloat({ min: -180, max: 180 }).toFloat(),
  body('description').optional().isString().trim().isLength({ max: 2000 }),
  body('services').optional().isArray({ max: 100 }),
  body('services.*').isString().trim().isLength({ min: 1, max: 100 })
];
export const registerHospitalExact = checkExact(registerHospitalValidator, { locations: ['body'] });

export const loginValidator = [
  loginIdentifier,
  body('password').isString().notEmpty().withMessage('Password is required'),
  body('accountType').optional().isIn(['USER', 'DRIVER', 'ADMIN']).withMessage('Invalid account type')
];
export const forgotPasswordValidator = [email];
export const resetPasswordValidator = [body('token').isString().trim().matches(/^[a-f0-9]{64}$/i).withMessage('A valid reset token is required'), password];
export const verifyEmailValidator = [body('token').isString().trim().matches(/^[a-f0-9]{64}$/i).withMessage('A valid verification token is required')];
export const resendVerificationValidator = [email];

export default { registerValidator, registerExact, registerDriverValidator, registerDriverExact, registerHospitalValidator, registerHospitalExact, loginValidator, forgotPasswordValidator, resetPasswordValidator, verifyEmailValidator, resendVerificationValidator };
