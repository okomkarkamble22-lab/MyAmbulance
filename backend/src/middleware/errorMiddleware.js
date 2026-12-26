
// Provides centralized Express error handling.

export const notFoundHandler = (request, response) => {
  void request;
  response.status(404).json({
    message: 'Route not found'
  });
};

export const errorHandler = (error, request, response, next) => {
  void request;
  void next;
  const isApiError = Number.isInteger(error.statusCode) && error.statusCode >= 400 && error.statusCode < 500;
  const isServiceUnavailable = error.name === 'ApiError' && error.statusCode === 503;
  const isDuplicate = error.code === 11000;
  const isValidation = error.name === 'ValidationError';
  const isCast = error.name === 'CastError';
  const isEmailDuplicate = Boolean(error.keyPattern?.email || error.keyValue?.email);
  if (!isApiError && !isServiceUnavailable && !isDuplicate && !isValidation && !isCast) console.error('Unhandled API error');
  const statusCode = isDuplicate ? 409 : isValidation || isCast ? 400 : isApiError ? error.statusCode : isServiceUnavailable ? 503 : 500;
  const duplicateMessage = isEmailDuplicate
    ? 'An account with this email already exists'
    : 'A record with these details already exists';
  const payload = { message: isDuplicate ? duplicateMessage : isValidation || isCast ? 'Invalid request' : isApiError || isServiceUnavailable ? error.message : 'Internal server error' };
  if (isApiError && error.details) payload.details = error.details;
  response.status(statusCode).json(payload);
};
