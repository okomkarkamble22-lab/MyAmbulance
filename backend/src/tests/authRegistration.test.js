import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { validationResult } from 'express-validator';
import { jest } from '@jest/globals';

jest.unstable_mockModule('../utils/generateToken.js', () => ({
  default: jest.fn(() => 'test-token')
}));
jest.unstable_mockModule('../services/emailService.js', () => ({
  default: { sendPasswordResetEmail: jest.fn(), sendVerificationEmail: jest.fn() }
}));

const { default: bcrypt } = await import('bcryptjs');
const { default: User, USER_ROLES } = await import('../models/User.js');
const authService = (await import('../services/authService.js')).default;
const emailService = (await import('../services/emailService.js')).default;
const { register: registerController, forgotPassword: forgotPasswordController } = await import('../controllers/authController.js');
const authMiddleware = (await import('../middleware/authMiddleware.js')).default;
const environment = (await import('../config/environment.js')).default;
const { registerValidator, loginValidator } = await import('../validators/authValidator.js');

const passwordHashHook = User.schema.s.hooks._pres
  .get('save')
  .find(({ fn }) => fn.name === 'hashPassword').fn;

const mockLoginUser = (user) => {
  const select = jest.fn().mockResolvedValue(user);
  jest.spyOn(User, 'findOne').mockReturnValue({ select });
  return select;
};

const validateRegistration = async (body) => {
  const request = { body };
  await Promise.all(registerValidator.map((validator) => validator.run(request)));
  return validationResult(request).array();
};
const validateLogin = async (body) => {
  const request = { body };
  await Promise.all(loginValidator.map((validator) => validator.run(request)));
  return validationResult(request).array();
};

describe('public registration security', () => {
  beforeEach(() => {
    emailService.sendPasswordResetEmail.mockReset().mockResolvedValue(true);
    emailService.sendVerificationEmail.mockReset().mockResolvedValue(true);
  });
  afterEach(() => jest.restoreAllMocks());

  test('normal registration creates an active, unverified PATIENT account', async () => {
    let createdUser;
    jest.spyOn(User, 'findOne').mockReturnValue({ select: jest.fn().mockResolvedValue(null) });
    jest.spyOn(User, 'create').mockImplementation(async (attributes) => {
      createdUser = attributes;
      return { toSafeObject: () => ({ role: attributes.role, isActive: attributes.isActive, isVerified: attributes.isVerified }) };
    });

    const result = await authService.register({
      name: 'Test User',
      email: 'TEST@example.com',
      phone: '9876543210',
      password: 'Password123!'
    });

    expect(createdUser).toMatchObject({
      name: 'Test User',
      email: 'test@example.com',
      phone: '9876543210',
      password: 'Password123!',
      role: USER_ROLES.PATIENT,
      isActive: true,
      isVerified: false
    });
    const rawVerificationToken = emailService.sendVerificationEmail.mock.calls[0][0].token;
    expect(createdUser.emailVerificationToken).toBe(crypto.createHash('sha256').update(rawVerificationToken).digest('hex'));
    expect(createdUser.emailVerificationExpires).toBeInstanceOf(Date);
    expect(result).toEqual({
      user: { role: USER_ROLES.PATIENT, isActive: true, isVerified: false },
      pendingApproval: false,
      verificationRequired: true
    });
  });

  test.each([USER_ROLES.ADMIN, USER_ROLES.DRIVER, USER_ROLES.HOSPITAL])(
    'service ignores a client-supplied %s role and account status fields',
    async (role) => {
      let createdUser;
      jest.spyOn(User, 'findOne').mockReturnValue({ select: jest.fn().mockResolvedValue(null) });
      jest.spyOn(User, 'create').mockImplementation(async (attributes) => {
        createdUser = attributes;
        return { toSafeObject: () => ({ role: attributes.role }) };
      });

      await authService.register({
        name: 'Test User',
        email: 'test@example.com',
        password: 'Password123!',
        role,
        isActive: false,
        isVerified: true,
        passwordChangedAt: new Date(),
        resetPasswordToken: 'attacker-token',
        resetPasswordExpires: new Date()
      });

      expect(createdUser.role).toBe(USER_ROLES.PATIENT);
      expect(createdUser.isActive).toBe(true);
      expect(createdUser.isVerified).toBe(false);
      expect(createdUser).not.toHaveProperty('passwordChangedAt');
      expect(createdUser).not.toHaveProperty('resetPasswordToken');
      expect(createdUser).not.toHaveProperty('resetPasswordExpires');
    }
  );

  test('controller forwards only name, email, phone and password', async () => {
    const registerSpy = jest.spyOn(authService, 'register').mockResolvedValue({
      user: { name: 'Test User' }, token: null, pendingApproval: false
    });
    const response = { status: jest.fn().mockReturnThis(), json: jest.fn().mockReturnThis() };

    await registerController({
      body: {
        name: 'Test User', email: 'test@example.com', phone: '9876543210', password: 'Password123!',
        role: USER_ROLES.ADMIN, isActive: true, isVerified: true
      }
    }, response);

    expect(registerSpy).toHaveBeenCalledWith({
      name: 'Test User', email: 'test@example.com', phone: '9876543210', password: 'Password123!'
    });
    expect(response.status).toHaveBeenCalledWith(201);
  });

  test('duplicate email is rejected before creating another user', async () => {
    jest.spyOn(User, 'exists').mockResolvedValue(true);
    jest.spyOn(User, 'findOne').mockReturnValue({ select: jest.fn().mockResolvedValue({ isVerified: true, role: USER_ROLES.PATIENT }) });
    const createSpy = jest.spyOn(User, 'create');

    await expect(authService.register({
      name: 'Test User', email: 'TEST@example.com', password: 'Password123!'
    })).rejects.toMatchObject({ statusCode: 409 });

    expect(User.findOne).toHaveBeenCalledWith({ email: 'test@example.com' });
    expect(createSpy).not.toHaveBeenCalled();
  });

  test('registration validation accepts supported phones and ignores role input', async () => {
    const errors = await validateRegistration({
      name: 'Test User', email: 'test@example.com', phone: '+1 (555) 123-4567',
      password: 'Password123!', role: USER_ROLES.DRIVER
    });
    expect(errors).toHaveLength(0);
    await expect(validateRegistration({
      name: 'Test User', email: 'test@example.com', phone: '+++++++', password: 'Password123!'
    })).resolves.toEqual(expect.arrayContaining([
      expect.objectContaining({ path: 'phone' })
    ]));
  });
});

describe('login policy', () => {
  afterEach(() => jest.restoreAllMocks());

  test('patient login succeeds with a safe user and token', async () => {
    const user = {
      role: USER_ROLES.PATIENT, isActive: true, isVerified: true,
      comparePassword: jest.fn().mockResolvedValue(true),
      toSafeObject: () => ({ role: USER_ROLES.PATIENT })
    };
    const select = mockLoginUser(user);

    const result = await authService.login({ email: 'TEST@example.com', password: 'Password123!' });

    expect(User.findOne).toHaveBeenCalledWith({ email: 'test@example.com' });
    expect(select).toHaveBeenCalledWith('+password');
    expect(user.comparePassword).toHaveBeenCalledWith('Password123!');
    expect(result).toEqual({ user: { role: USER_ROLES.PATIENT }, token: 'test-token' });
  });

  test('driver login succeeds only for an active DRIVER account', async () => {
    const driver = {
      role: USER_ROLES.DRIVER, isActive: true,
      comparePassword: jest.fn().mockResolvedValue(true),
      toSafeObject: () => ({ role: USER_ROLES.DRIVER })
    };
    mockLoginUser(driver);
    await expect(authService.login({
      email: 'driver@example.com', password: 'Password123!', accountType: 'DRIVER'
    })).resolves.toEqual({ user: { role: USER_ROLES.DRIVER }, token: 'test-token' });

    jest.restoreAllMocks();
    const patient = {
      role: USER_ROLES.PATIENT, isActive: true, isVerified: true,
      comparePassword: jest.fn().mockResolvedValue(true), toSafeObject: () => ({})
    };
    mockLoginUser(patient);
    await expect(authService.login({
      email: 'patient@example.com', password: 'Password123!', accountType: 'DRIVER'
    })).rejects.toMatchObject({ statusCode: 401 });
  });

  test('admin login is restricted to ADMIN accounts and cannot use USER login', async () => {
    const admin = {
      role: USER_ROLES.ADMIN, isActive: true,
      comparePassword: jest.fn().mockResolvedValue(true),
      toSafeObject: () => ({ role: USER_ROLES.ADMIN })
    };
    mockLoginUser(admin);
    await expect(authService.login({ email: 'admin@example.com', password: 'Password123!', accountType: 'ADMIN' }))
      .resolves.toEqual({ user: { role: USER_ROLES.ADMIN }, token: 'test-token' });

    jest.restoreAllMocks();
    mockLoginUser(admin);
    await expect(authService.login({ email: 'admin@example.com', password: 'Password123!' }))
      .rejects.toMatchObject({ statusCode: 401, message: 'Use the administrator login' });
  });

  test('driver account cannot use USER login and inactive accounts are rejected', async () => {
    mockLoginUser({
      role: USER_ROLES.DRIVER, isActive: true,
      comparePassword: jest.fn().mockResolvedValue(true)
    });
    await expect(authService.login({ email: 'driver@example.com', password: 'Password123!' }))
      .rejects.toMatchObject({ statusCode: 401, message: 'Use the ambulance driver login' });

    jest.restoreAllMocks();
    mockLoginUser({
      role: USER_ROLES.PATIENT, isActive: false, isVerified: true,
      comparePassword: jest.fn().mockResolvedValue(true)
    });
    await expect(authService.login({ email: 'inactive@example.com', password: 'Password123!' }))
      .rejects.toMatchObject({ statusCode: 403 });
  });

  test('invalid credentials keep the generic response', async () => {
    mockLoginUser(null);
    await expect(authService.login({ email: 'missing@example.com', password: 'bad' }))
      .rejects.toMatchObject({ statusCode: 401, message: 'Invalid email or password' });
  });

  test('phone login accepts one exact phone match and rejects ambiguous matches', async () => {
    const driver = {
      role: USER_ROLES.DRIVER, isActive: true,
      comparePassword: jest.fn().mockResolvedValue(true),
      toSafeObject: () => ({ role: USER_ROLES.DRIVER })
    };
    const limit = jest.fn().mockResolvedValue([driver]);
    const select = jest.fn().mockReturnValue({ limit });
    jest.spyOn(User, 'find').mockReturnValue({ select });

    await expect(authService.login({
      email: '+1 (555) 123-4567', password: 'Password123!', accountType: 'DRIVER'
    })).resolves.toMatchObject({ user: { role: USER_ROLES.DRIVER }, token: 'test-token' });
    expect(User.find).toHaveBeenCalledWith({ phone: '+1 (555) 123-4567' });
    expect(limit).toHaveBeenCalledWith(2);

    jest.restoreAllMocks();
    const anotherUser = { ...driver };
    jest.spyOn(User, 'find').mockReturnValue({
      select: jest.fn().mockReturnValue({ limit: jest.fn().mockResolvedValue([driver, anotherUser]) })
    });
    await expect(authService.login({ email: '+1 (555) 123-4567', password: 'Password123!' }))
      .rejects.toMatchObject({ statusCode: 401, message: 'Invalid email or password' });
  });

  test('login validation accepts email and mobile identifiers but rejects malformed input', async () => {
    await expect(validateLogin({ email: 'User@Example.com', password: 'Password123!' })).resolves.toHaveLength(0);
    await expect(validateLogin({ email: '+1 (555) 123-4567', password: 'Password123!' })).resolves.toHaveLength(0);
    await expect(validateLogin({ email: 'not-an-identifier', password: 'Password123!' }))
      .resolves.toEqual(expect.arrayContaining([expect.objectContaining({ path: 'email' })]));
  });
});

describe('password reset security', () => {
  beforeEach(() => {
    emailService.sendPasswordResetEmail.mockReset().mockResolvedValue(true);
    emailService.sendVerificationEmail.mockReset().mockResolvedValue(true);
  });
  afterEach(() => jest.restoreAllMocks());

  test('stores only a SHA-256 reset token, emails the raw token and returns no token', async () => {
    const user = { email: 'test@example.com', save: jest.fn().mockResolvedValue(undefined) };
    const select = jest.fn().mockResolvedValue(user);
    jest.spyOn(User, 'findOne').mockReturnValue({ select });

    const result = await authService.createPasswordReset('TEST@example.com');
    const emailPayload = emailService.sendPasswordResetEmail.mock.calls[0][0];

    expect(User.findOne).toHaveBeenCalledWith({ email: 'test@example.com' });
    expect(select).toHaveBeenCalledWith('+resetPasswordToken +resetPasswordExpires');
    expect(emailPayload.token).toMatch(/^[a-f0-9]{64}$/);
    expect(user.resetPasswordToken).toBe(crypto.createHash('sha256').update(emailPayload.token).digest('hex'));
    expect(user.resetPasswordToken).not.toBe(emailPayload.token);
    expect(user.resetPasswordExpires.getTime()).toBeGreaterThan(Date.now());
    expect(result).toBeUndefined();
  });

  test('email delivery failure clears the stored reset token and expiry', async () => {
    const user = { email: 'test@example.com', save: jest.fn().mockResolvedValue(undefined) };
    const select = jest.fn().mockResolvedValue(user);
    jest.spyOn(User, 'findOne').mockReturnValue({ select });
    emailService.sendPasswordResetEmail.mockRejectedValue(new Error('delivery failed'));

    await expect(authService.createPasswordReset('test@example.com')).resolves.toBeUndefined();
    expect(user.save).toHaveBeenCalledTimes(2);
    expect(user.resetPasswordToken).toBeUndefined();
    expect(user.resetPasswordExpires).toBeUndefined();
  });

  test('forgot-password response is generic whether or not an account exists', async () => {
    const response = { json: jest.fn().mockReturnThis() };
    const request = { body: { email: 'test@example.com' } };
    const findOne = jest.spyOn(User, 'findOne');

    findOne.mockReturnValueOnce({ select: jest.fn().mockResolvedValue(null) });
    await forgotPasswordController(request, response);

    const user = { email: 'test@example.com', save: jest.fn().mockResolvedValue(undefined) };
    findOne.mockReturnValueOnce({ select: jest.fn().mockResolvedValue(user) });
    await forgotPasswordController(request, response);

    const genericResponse = expect.objectContaining({
      message: 'If an account exists, password reset instructions will be sent'
    });
    expect(response.json).toHaveBeenNthCalledWith(1, genericResponse);
    expect(response.json).toHaveBeenNthCalledWith(2, genericResponse);
    jest.spyOn(authService, 'createPasswordReset').mockRejectedValue(new Error('database error'));
    jest.spyOn(console, 'error').mockImplementation(() => {});
    await forgotPasswordController(request, response);
    expect(response.json).toHaveBeenNthCalledWith(3, genericResponse);
    expect(JSON.stringify(response.json.mock.calls)).not.toContain('reset-token');
  });

  test('expired tokens are rejected and token consumption is atomic and single-use', async () => {
    const findOneAndUpdate = jest.spyOn(User, 'findOneAndUpdate').mockResolvedValue(null);
    const expiredRawToken = 'expired-token';
    await expect(authService.resetPassword(expiredRawToken, 'NewPassword123!'))
      .rejects.toMatchObject({ statusCode: 400 });
    const expiredFilter = findOneAndUpdate.mock.calls[0][0];
    expect(expiredFilter.resetPasswordToken).toBe(crypto.createHash('sha256').update(expiredRawToken).digest('hex'));
    expect(expiredFilter.resetPasswordExpires.$gt).toBeInstanceOf(Date);
    expect(findOneAndUpdate.mock.calls[0][1]).toEqual({
      $unset: { resetPasswordToken: 1, resetPasswordExpires: 1 }
    });
    expect(findOneAndUpdate.mock.calls[0][2]).toMatchObject({ returnDocument: 'before' });

    jest.restoreAllMocks();
    let available = true;
    const user = {
      resetPasswordToken: 'stored-hash', resetPasswordExpires: new Date(Date.now() + 60_000),
      save: jest.fn(async function save() { available = false; }),
      toSafeObject: () => ({ email: 'test@example.com' })
    };
    jest.spyOn(User, 'findOneAndUpdate').mockImplementation(() => Promise.resolve(available ? user : null));
    await expect(authService.resetPassword('single-use-token', 'NewPassword123!'))
      .resolves.toEqual({ email: 'test@example.com' });
    await expect(authService.resetPassword('single-use-token', 'AnotherPassword123!'))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  test('password reset hashes the new password and invalidates previously issued JWTs', async () => {
    const userId = '507f1f77bcf86cd799439011';
    const oldPasswordHash = await bcrypt.hash('OldPassword123!', 12);
    const user = User.hydrate({
      _id: userId, name: 'Test User', email: 'test@example.com', password: oldPasswordHash,
      role: USER_ROLES.PATIENT, isActive: true, resetPasswordToken: 'unused',
      resetPasswordExpires: new Date(Date.now() + 60_000)
    });
    user.save = async function saveWithPasswordHook() {
      await passwordHashHook.call(this);
    };
    jest.spyOn(User, 'findOneAndUpdate').mockResolvedValue(user);

    const previousSecret = environment.jwtSecret;
    environment.jwtSecret = 'auth-test-secret';
    try {
      const issuedAt = Math.floor((Date.now() - 5_000) / 1000);
      const oldToken = jwt.sign({ sub: userId, iat: issuedAt }, environment.jwtSecret);
      await authService.resetPassword('one-time-token', 'NewPassword123!');

      expect(await bcrypt.compare('NewPassword123!', user.password)).toBe(true);
      expect(user.passwordChangedAt).toBeInstanceOf(Date);

      jest.spyOn(User, 'findById').mockResolvedValue(user);
      const next = jest.fn();
      await authMiddleware({ headers: { authorization: `Bearer ${oldToken}` } }, {}, next);
      expect(next).toHaveBeenCalledWith(expect.objectContaining({ statusCode: 401 }));
    } finally {
      environment.jwtSecret = previousSecret;
    }
  });
});

describe('User password hashing middleware', () => {
  afterEach(() => jest.restoreAllMocks());

  test('hashes modified passwords and propagates hashing errors', async () => {
    const newUser = { password: 'Password123!', isNew: true, isModified: (field) => field === 'password' };
    await passwordHashHook.call(newUser);
    expect(newUser.password).not.toBe('Password123!');
    expect(await bcrypt.compare('Password123!', newUser.password)).toBe(true);

    const hashError = new Error('hash failed');
    const hashSpy = jest.spyOn(bcrypt, 'hash').mockRejectedValueOnce(hashError);
    await expect(passwordHashHook.call({ password: 'NewPassword123!', isNew: true, isModified: () => true }))
      .rejects.toBe(hashError);
    hashSpy.mockRestore();
  });

  test('does not rehash unchanged passwords and timestamps existing password changes', async () => {
    const existingHash = await bcrypt.hash('Password123!', 12);
    const hashSpy = jest.spyOn(bcrypt, 'hash');
    const unchangedUser = { password: existingHash, isNew: false, isModified: () => false };
    await passwordHashHook.call(unchangedUser);
    expect(unchangedUser.password).toBe(existingHash);
    expect(hashSpy).not.toHaveBeenCalled();

    const changedUser = {
      password: 'NewPassword123!', isNew: false,
      isModified: (field) => field === 'password'
    };
    await passwordHashHook.call(changedUser);
    expect(changedUser.password).not.toBe('NewPassword123!');
    expect(changedUser.passwordChangedAt).toBeInstanceOf(Date);
    expect(hashSpy).toHaveBeenCalledTimes(1);
    hashSpy.mockRestore();
    expect(await bcrypt.compare('NewPassword123!', changedUser.password)).toBe(true);
  });
});
