import { validationResult } from 'express-validator';
import ApiError from '../utils/ApiError.js';

const validateMiddleware = (request, response, next) => {
  const errors = validationResult(request);
  if (!errors.isEmpty()) {
    const safeErrors = errors.array().map(({ type, msg, path, location }) => ({ type, msg, path, location }));
    return next(new ApiError(400, 'Validation failed', safeErrors));
  }
  return next();
};

export default validateMiddleware;
