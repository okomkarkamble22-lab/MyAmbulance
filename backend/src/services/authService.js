import crypto from 'crypto';
import User, { USER_ROLES } from '../models/User.js';
import ApiError from '../utils/ApiError.js';
import environment from '../config/environment.js';
import generateToken from '../utils/generateToken.js';
import emailService from './emailService.js';

const safeUser = (user) => user.toSafeObject();

export const register = async ({ name, email, phone, password }) => {
  const normalizedEmail = email.trim().toLowerCase();
  if (await User.exists({ email: normalizedEmail })) throw new ApiError(409, 'An account with this email already exists');

  const user = await User.create({
    name,
    email: normalizedEmail,
    phone,
    password,
    role: USER_ROLES.PATIENT,
    isActive: true,
    isVerified: false
  });

  return { user: safeUser(user), token: generateToken(user), pendingApproval: false };
};

export const login = async ({ email, password, accountType = 'USER' }) => {
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+password');
  if (!user || !(await user.comparePassword(password))) throw new ApiError(401, 'Invalid email or password');
  if (accountType === 'DRIVER' && user.role !== USER_ROLES.DRIVER) throw new ApiError(401, 'This account is not registered as an ambulance driver');
  if (accountType === 'USER' && user.role === USER_ROLES.DRIVER) throw new ApiError(401, 'Use the ambulance driver login');
  if (!user.isActive) throw new ApiError(403, 'This account is pending approval or inactive');
  return { user: safeUser(user), token: generateToken(user) };
};

export const createPasswordReset = async (email) => {
  const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+resetPasswordToken +resetPasswordExpires');
  if (!user) return;
  const rawToken = crypto.randomBytes(32).toString('hex');
  user.resetPasswordToken = crypto.createHash('sha256').update(rawToken).digest('hex');
  user.resetPasswordExpires = new Date(Date.now() + environment.passwordResetExpiresMs);
  await user.save({ validateBeforeSave: false });
  try {
    const delivered = await emailService.sendPasswordResetEmail({ email: user.email, token: rawToken });
    if (delivered === false) throw new Error('Password reset email delivery is unavailable');
  } catch {
    user.resetPasswordToken = undefined;
    user.resetPasswordExpires = undefined;
    await user.save({ validateBeforeSave: false });
  }
};

export const resetPassword = async (rawToken, password) => {
  const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
  const user = await User.findOneAndUpdate(
    { resetPasswordToken: hashedToken, resetPasswordExpires: { $gt: new Date() } },
    { $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 } },
    { new: false }
  );
  if (!user) throw new ApiError(400, 'Reset token is invalid or expired');
  user.password = password;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpires = undefined;
  await user.save();
  return safeUser(user);
};

export default { register, login, createPasswordReset, resetPassword };
