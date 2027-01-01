import authService from '../services/authService.js';
import ApiResponse from '../utils/ApiResponse.js';
import environment from '../config/environment.js';
import { getToken } from '../middleware/authMiddleware.js';

const cookieOptions = () => [
  `${environment.cookieName}=`,
  'Path=/',
  'HttpOnly',
  'SameSite=Lax',
  'Max-Age=0',
  environment.nodeEnv === 'production' ? 'Secure' : ''
].filter(Boolean).join('; ');

const setAuthCookie = (response, token) => response.setHeader('Set-Cookie', [
  `${environment.cookieName}=${encodeURIComponent(token)}`,
  'Path=/',
  'HttpOnly',
  'SameSite=Lax',
  `Max-Age=${Math.floor(environment.cookieMaxAgeMs / 1000)}`,
  environment.nodeEnv === 'production' ? 'Secure' : ''
].filter(Boolean).join('; '));

export const register = async (request, response) => {
  const { name, email, phone, password } = request.body;
  const result = await authService.register({ name, email, phone, password });
  if (result.token) setAuthCookie(response, result.token);
  return response.status(201).json(new ApiResponse({ user: result.user, pendingApproval: result.pendingApproval, verificationRequired: result.verificationRequired }, result.resent ? 'If an account needs verification, new instructions will be sent.' : 'Registration successful. Verify your email before signing in.'));
};

export const registerDriver = async (request, response) => {
  const result = await authService.registerDriver(request.body);
  return response.status(201).json(new ApiResponse({ user: result.user, pendingApproval: true }, 'Driver registration submitted for Admin approval'));
};

export const registerHospital = async (request, response) => {
  const { hospitalName, address, city, state, postalCode, contactPhone, publicEmail, latitude, longitude, description, services, ...account } = request.body;
  const result = await authService.registerHospital({
    ...account,
    hospital: { name: hospitalName, address, city, state, postalCode, contactPhone, publicEmail, latitude, longitude, description, services }
  });
  return response.status(201).json(new ApiResponse({ user: result.user, pendingApproval: true }, 'Hospital registration submitted for Admin approval'));
};

export const login = async (request, response) => {
  const result = await authService.login(request.body);
  setAuthCookie(response, result.token);
  return response.json(new ApiResponse({ user: result.user, token: result.token }, 'Login successful'));
};

export const logout = async (request, response) => {
  response.setHeader('Set-Cookie', cookieOptions());
  return response.json(new ApiResponse(null, 'Logout successful'));
};

export const me = async (request, response) => {
  const token = getToken(request);
  return response.json(new ApiResponse({ user: request.user, ...(token ? { token } : {}) }));
};

export const forgotPassword = async (request, response) => {
  try {
    await authService.createPasswordReset(request.body.email);
  } catch {
    // Keep account-existence responses indistinguishable and avoid logging submitted data.
    console.error('Password reset request could not be completed');
  }
  return response.json(new ApiResponse(null, 'If an account exists, password reset instructions will be sent'));
};

export const resetPassword = async (request, response) => {
  const user = await authService.resetPassword(request.body.token, request.body.password);
  return response.json(new ApiResponse({ user }, 'Password reset successful'));
};

export const verifyEmail = async (request, response) => {
  const user = await authService.verifyEmail(request.body.token);
  return response.json(new ApiResponse({ user }, 'Email verified successfully'));
};

export const resendVerification = async (request, response) => {
  try {
    await authService.resendVerification(request.body.email);
  } catch {
    console.error('Verification email request could not be completed');
  }
  return response.json(new ApiResponse(null, 'If an unverified account exists, verification instructions will be sent'));
};

export default { register, registerDriver, registerHospital, login, logout, me, forgotPassword, resetPassword, verifyEmail, resendVerification };
