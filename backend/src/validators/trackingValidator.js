import { body, checkExact } from 'express-validator';

export const locationValidator = [
  body('ambulanceId').isMongoId(),
  body('bookingId').optional().isMongoId(),
  body('latitude').isFloat({ min: -90, max: 90 }).toFloat(),
  body('longitude').isFloat({ min: -180, max: 180 }).toFloat(),
  body('accuracy').optional().isFloat({ min: 0, max: 10000 }).toFloat(),
  body('heading').optional().isFloat({ min: 0, max: 360 }).toFloat(),
  body('speed').optional().isFloat({ min: 0, max: 1000 }).toFloat(),
  checkExact(['ambulanceId', 'bookingId', 'latitude', 'longitude', 'accuracy', 'heading', 'speed'].map((field) => body(field).optional()), { locations: ['body'] })
];

export default { locationValidator };
