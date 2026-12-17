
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

  const isApiError =
    Number.isInteger(error.statusCode) &&
    error.statusCode >= 400 &&
    error.statusCode < 500;

  const isDuplicate = error.code === 11000;
  const isValidation = error.name === 'ValidationError';

  if (!isApiError && !isDuplicate && !isValidation) {
    console.error('Unhandled API error:', error);
  }

  const statusCode = isDuplicate
    ? 409
    : isValidation
      ? 400
      : isApiError
        ? error.statusCode
        : 500;

  const payload = {
    success: false,
    message: isDuplicate
      ? 'A record with this value already exists'
      : isValidation
        ? 'Invalid request'
        : isApiError
          ? error.message
          : 'Internal server error'
  };

  if (isApiError && error.details) {
    payload.details = error.details;
  }

  response.status(statusCode).json(payload);
};
