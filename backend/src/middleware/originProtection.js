import environment from '../config/environment.js';
import ApiError from '../utils/ApiError.js';

const hasAuthCookie = (request) => (request.headers.cookie || '')
  .split(';')
  .some((part) => part.trim().startsWith(`${environment.cookieName}=`));

const originProtection = (request, response, next) => {
  const origin = request.headers.origin;
  let trustedOrigin;
  try {
    trustedOrigin = new URL(environment.clientUrl).origin;
  } catch {
    return next(new ApiError(500, 'Client origin is not configured'));
  }

  if (origin && origin !== trustedOrigin) return next(new ApiError(403, 'Request origin is not allowed'));
  // CORS governs browser reads, not state changes. Require an explicit trusted
  // Origin for ambient cookie credentials; bearer credentials are not ambient.
  if (hasAuthCookie(request) && origin !== trustedOrigin) {
    return next(new ApiError(403, 'A trusted Origin is required for cookie-authenticated changes'));
  }
  return next();
};

export default originProtection;
