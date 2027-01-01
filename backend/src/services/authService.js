import crypto from 'crypto';
import User, { USER_ROLES } from '../models/User.js';
import Driver from '../models/Driver.js';
import Hospital from '../models/Hospital.js';
import ApiError from '../utils/ApiError.js';
import environment from '../config/environment.js';
import generateToken from '../utils/generateToken.js';
import emailService from './emailService.js';

const safeUser = (user) => user.toSafeObject();

export const register = async ({ name, email, phone, password }) => {
  const normalizedEmail = email.trim().toLowerCase();
  const existingUser = await User.findOne({ email: normalizedEmail }).select('+emailVerificationToken +emailVerificationExpires');
  if (existingUser) {
    if (existingUser.isVerified || existingUser.role !== USER_ROLES.PATIENT) {
      throw new ApiError(409, 'An account with this email already exists');
    }
    await resendVerification(normalizedEmail);
    return { user: safeUser(existingUser), pendingApproval: false, verificationRequired: true, resent: true };
  }

  const rawToken = crypto.randomBytes(32).toString('hex');

  const user = await User.create({
    name,
    email: normalizedEmail,
    phone,
    password,
    role: USER_ROLES.PATIENT,
    isActive: true,
    isVerified: false,
    emailVerificationToken: crypto.createHash('sha256').update(rawToken).digest('hex'),
    emailVerificationExpires: new Date(Date.now() + environment.emailVerificationExpiresMs)
  });

  try {
    const delivered = await emailService.sendVerificationEmail({ email: user.email, token: rawToken });
    if (delivered === false) throw new Error('Verification email delivery is unavailable');
  } catch (error) {
    user.emailVerificationToken = undefined;
    user.emailVerificationExpires = undefined;
    await user.save({ validateBeforeSave: false });
    console.error(`Verification email delivery failed: ${error.message}`);
    throw new ApiError(503, 'Your account was created, but verification email delivery failed. Please request another verification email later.');
  }

  return { user: safeUser(user), pendingApproval: false, verificationRequired: true };
};

const assertNewEmail = async (email) => {
  const normalizedEmail = email.trim().toLowerCase();
  if (await User.exists({ email: normalizedEmail })) throw new ApiError(409, 'An account with this email already exists');
  return normalizedEmail;
};

export const registerDriver = async (input) => {
  const { name, email, phone, password, displayName } = input;
  const normalizedEmail = await assertNewEmail(email);
  const user = await User.create({
    name,
    email: normalizedEmail,
    phone,
    password,
    role: USER_ROLES.DRIVER,
    isActive: false,
    isVerified: true
  });
  try {
    await Driver.create({
      user: user._id,
      displayName: displayName || name,
      alternatePhone: input.alternatePhone,
      dateOfBirth: input.dateOfBirth,
      residentialAddress: input.residentialAddress,
      city: input.city,
      state: input.state,
      postalCode: input.postalCode,
      identity: { aadhaarLast4: input.aadhaarNumber?.slice(-4), panLast4: input.panNumber?.slice(-4) },
      licence: { numberMasked: input.licenceNumber ? `••••${input.licenceNumber.slice(-4)}` : undefined, expiryDate: input.licenceExpiryDate, issuingState: input.licenceIssuingState },
      vehicle: { registrationNumber: input.vehicleRegistrationNumber, category: input.vehicleCategory, model: input.vehicleModel, manufacturer: input.vehicleManufacturer, manufacturingYear: input.vehicleManufacturingYear, insuranceExpiryDate: input.insuranceExpiryDate },
      experienceYears: input.experienceYears,
      emergencyContact: { name: input.emergencyContactName, phone: input.emergencyContactPhone },
      documents: input.documents || [],
      licenceVerificationStatus: 'PENDING',
      registrationStatus: 'PENDING',
      employmentStatus: 'INACTIVE'
    });
  } catch (error) {
    await User.deleteOne({ _id: user._id });
    throw error;
  }
  return { user: safeUser(user), pendingApproval: true, verificationRequired: false };
};

export const registerHospital = async ({ name, email, phone, password, hospital }) => {
  const normalizedEmail = await assertNewEmail(email);
  const user = await User.create({
    name,
    email: normalizedEmail,
    phone,
    password,
    role: USER_ROLES.HOSPITAL,
    isActive: false,
    isVerified: true
  });
  try {
    await Hospital.create({
      ownerUser: user._id,
      ...hospital,
      approvalStatus: 'PENDING',
      isActive: true
    });
  } catch (error) {
    await User.deleteOne({ _id: user._id });
    throw error;
  }
  return { user: safeUser(user), pendingApproval: true, verificationRequired: false };
};

export const login = async ({ email, password, accountType = 'USER' }) => {
  const identifier = email.trim();
  const isEmail = identifier.includes('@');
  let user;
  if (isEmail) {
    user = await User.findOne({ email: identifier.toLowerCase() }).select('+password');
  } else {
    const matches = await User.find({ phone: identifier }).select('+password').limit(2);
    // Phone numbers are not unique in the current schema; reject ambiguous matches.
    user = matches.length === 1 ? matches[0] : null;
  }
  if (!user || !(await user.comparePassword(password))) throw new ApiError(401, 'Invalid email or password');
  if (accountType === 'DRIVER' && user.role !== USER_ROLES.DRIVER) throw new ApiError(401, 'This account is not registered as an ambulance driver');
  if (accountType === 'ADMIN' && user.role !== USER_ROLES.ADMIN) throw new ApiError(401, 'This account is not registered as an administrator');
  if (accountType === 'USER' && user.role === USER_ROLES.DRIVER) throw new ApiError(401, 'Use the ambulance driver login');
  if (accountType === 'USER' && user.role === USER_ROLES.ADMIN) throw new ApiError(401, 'Use the administrator login');
  if (!user.isActive) throw new ApiError(403, 'This account is pending approval or inactive');
  if (user.role === USER_ROLES.PATIENT && !user.isVerified) throw new ApiError(403, 'Please verify your email before signing in');
  return { user: safeUser(user), token: generateToken(user) };
};

export const verifyEmail = async (rawToken) => {
  const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
  const user = await User.findOneAndUpdate(
    { emailVerificationToken: hashedToken, emailVerificationExpires: { $gt: new Date() }, isVerified: false },
    { $set: { isVerified: true }, $unset: { emailVerificationToken: 1, emailVerificationExpires: 1 } },
    { returnDocument: 'after' }
  );
  if (!user) throw new ApiError(400, 'Verification token is invalid, expired, or already used');
  return safeUser(user);
};

export const resendVerification = async (email) => {
  const user = await User.findOne({ email: email.trim().toLowerCase() })
    .select('+emailVerificationToken +emailVerificationExpires');
  if (!user || user.role !== USER_ROLES.PATIENT || user.isVerified) return;

  const rawToken = crypto.randomBytes(32).toString('hex');
  const hashedToken = crypto.createHash('sha256').update(rawToken).digest('hex');
  user.emailVerificationToken = hashedToken;
  user.emailVerificationExpires = new Date(Date.now() + environment.emailVerificationExpiresMs);
  await user.save({ validateBeforeSave: false });
  try {
    const delivered = await emailService.sendVerificationEmail({ email: user.email, token: rawToken });
    if (delivered === false) throw new Error('Verification email delivery is unavailable');
  } catch (error) {
    await User.updateOne(
      { _id: user._id, emailVerificationToken: hashedToken },
      { $unset: { emailVerificationToken: 1, emailVerificationExpires: 1 } }
    );
    console.error(`Verification email delivery failed: ${error.message}`);
    throw new ApiError(503, 'Verification email delivery is temporarily unavailable');
  }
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
    { returnDocument: 'before' }
  );
  if (!user) throw new ApiError(400, 'Reset token is invalid or expired');
  user.password = password;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpires = undefined;
  await user.save();
  return safeUser(user);
};

export default { register, registerDriver, registerHospital, login, verifyEmail, resendVerification, createPasswordReset, resetPassword };
