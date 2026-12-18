import crypto from 'crypto';
import { jest } from '@jest/globals';

jest.unstable_mockModule('../services/emailService.js', () => ({
  default: {
    sendPasswordResetEmail: jest.fn(),
    sendVerificationEmail: jest.fn()
  }
}));

const { default: User, USER_ROLES } = await import('../models/User.js');
const authService = (await import('../services/authService.js')).default;
const emailService = (await import('../services/emailService.js')).default;
const authRoutes = (await import('../routes/authRoutes.js')).default;

describe('email verification workflow', () => {
  beforeEach(() => emailService.sendVerificationEmail.mockReset().mockResolvedValue(true));
  afterEach(() => jest.restoreAllMocks());

  test('registration stores a token hash and sends the raw token only by email', async () => {
    let created;
    const user = { email: 'patient@example.com', toSafeObject: () => ({ email: 'patient@example.com', isVerified: false }) };
    jest.spyOn(User, 'findOne').mockReturnValue({ select: jest.fn().mockResolvedValue(null) });
    jest.spyOn(User, 'create').mockImplementation(async (data) => { created = data; return user; });
    emailService.sendVerificationEmail.mockResolvedValue(true);

    const result = await authService.register({ name: 'Patient One', email: 'Patient@example.com', password: 'Password123!' });
    const rawToken = emailService.sendVerificationEmail.mock.calls[0][0].token;

    expect(created.role).toBe(USER_ROLES.PATIENT);
    expect(created.isActive).toBe(true);
    expect(created.isVerified).toBe(false);
    expect(created.emailVerificationToken).toBe(crypto.createHash('sha256').update(rawToken).digest('hex'));
    expect(created.emailVerificationToken).not.toBe(rawToken);
    expect(result).not.toHaveProperty('token');
    expect(JSON.stringify(result)).not.toContain(rawToken);
  });

  test('verification atomically marks the user and clears token fields', async () => {
    const user = { toSafeObject: () => ({ isVerified: true }) };
    const update = jest.spyOn(User, 'findOneAndUpdate').mockResolvedValue(user);
    const rawToken = 'a'.repeat(64);

    await expect(authService.verifyEmail(rawToken)).resolves.toEqual({ isVerified: true });
    expect(update.mock.calls[0][0]).toMatchObject({
      emailVerificationToken: crypto.createHash('sha256').update(rawToken).digest('hex'),
      isVerified: false
    });
    expect(update.mock.calls[0][0].emailVerificationExpires.$gt).toBeInstanceOf(Date);
    expect(update.mock.calls[0][1]).toEqual({
      $set: { isVerified: true },
      $unset: { emailVerificationToken: 1, emailVerificationExpires: 1 }
    });
    expect(update.mock.calls[0][2]).toMatchObject({ returnDocument: 'after' });
  });

  test.each(['invalid', 'expired', 'already used'])('%s verification token is rejected', async () => {
    jest.spyOn(User, 'findOneAndUpdate').mockResolvedValue(null);
    await expect(authService.verifyEmail('bad-token')).rejects.toMatchObject({ statusCode: 400 });
  });

  test('resend rotates the token and does not expose account status', async () => {
    const oldHash = 'old-hash';
    const user = {
      email: 'patient@example.com', role: USER_ROLES.PATIENT, isVerified: false,
      emailVerificationToken: oldHash, save: jest.fn().mockResolvedValue(undefined)
    };
    jest.spyOn(User, 'findOne').mockReturnValue({ select: jest.fn().mockResolvedValue(user) });
    emailService.sendVerificationEmail.mockResolvedValue(true);

    await expect(authService.resendVerification('PATIENT@example.com')).resolves.toBeUndefined();
    const rawToken = emailService.sendVerificationEmail.mock.calls[0][0].token;
    expect(user.emailVerificationToken).not.toBe(oldHash);
    expect(user.emailVerificationToken).toBe(crypto.createHash('sha256').update(rawToken).digest('hex'));
    expect(user.emailVerificationExpires).toBeInstanceOf(Date);
  });

  test('resend is a no-op for missing and already verified accounts', async () => {
    const findOne = jest.spyOn(User, 'findOne');
    findOne.mockReturnValueOnce({ select: jest.fn().mockResolvedValue(null) });
    await expect(authService.resendVerification('missing@example.com')).resolves.toBeUndefined();
    findOne.mockReturnValueOnce({ select: jest.fn().mockResolvedValue({ role: USER_ROLES.PATIENT, isVerified: true }) });
    await expect(authService.resendVerification('verified@example.com')).resolves.toBeUndefined();
    expect(emailService.sendVerificationEmail).not.toHaveBeenCalled();
  });

  test('delivery failure clears registration token fields', async () => {
    const user = {
      email: 'patient@example.com',
      toSafeObject: () => ({ isVerified: false }),
      save: jest.fn().mockResolvedValue(undefined)
    };
    jest.spyOn(User, 'findOne').mockReturnValue({ select: jest.fn().mockResolvedValue(null) });
    jest.spyOn(User, 'create').mockImplementation(async (data) => {
      user.emailVerificationToken = data.emailVerificationToken;
      user.emailVerificationExpires = data.emailVerificationExpires;
      return user;
    });
    emailService.sendVerificationEmail.mockRejectedValue(new Error('mail unavailable'));
    jest.spyOn(console, 'error').mockImplementation(() => {});

    await expect(authService.register({ name: 'Patient One', email: user.email, password: 'Password123!' }))
      .rejects.toMatchObject({ statusCode: 503 });
    expect(user.emailVerificationToken).toBeUndefined();
    expect(user.emailVerificationExpires).toBeUndefined();
  });

  test('a later resend creates a fresh token after delivery becomes available', async () => {
    const user = {
      _id: 'user-id', email: 'patient@example.com', role: USER_ROLES.PATIENT, isVerified: false,
      emailVerificationToken: undefined, emailVerificationExpires: undefined,
      save: jest.fn().mockResolvedValue(undefined)
    };
    jest.spyOn(User, 'findOne').mockReturnValue({ select: jest.fn().mockResolvedValue(user) });
    emailService.sendVerificationEmail.mockResolvedValue(true);

    await expect(authService.resendVerification(user.email)).resolves.toBeUndefined();
    const rawToken = emailService.sendVerificationEmail.mock.calls[0][0].token;
    expect(user.emailVerificationToken).toBe(crypto.createHash('sha256').update(rawToken).digest('hex'));
    expect(user.emailVerificationExpires).toBeInstanceOf(Date);
  });

  test('unverified PATIENTs cannot log in while provisioned DRIVER and HOSPITAL roles remain eligible', async () => {
    const query = { select: jest.fn() };
    const findOne = jest.spyOn(User, 'findOne').mockReturnValue(query);
    query.select.mockResolvedValue({
      role: USER_ROLES.PATIENT, isActive: true, isVerified: false,
      comparePassword: async () => true
    });
    await expect(authService.login({ email: 'p@example.com', password: 'Password123!' }))
      .rejects.toMatchObject({ statusCode: 403 });

    for (const role of [USER_ROLES.DRIVER, USER_ROLES.HOSPITAL]) {
      query.select.mockResolvedValueOnce({
        _id: { toString: () => `id-${role}` }, role, isActive: true, isVerified: false,
        comparePassword: async () => true, toSafeObject: () => ({ role })
      });
      await expect(authService.login({
        email: `${role.toLowerCase()}@example.com`, password: 'Password123!',
        ...(role === USER_ROLES.DRIVER ? { accountType: 'DRIVER' } : {})
      })).resolves.toMatchObject({ user: { role }, token: expect.anything() });
    }
    expect(findOne).toHaveBeenCalledTimes(3);
  });

  test('routes expose both verification endpoints', () => {
    const paths = authRoutes.stack.filter((layer) => layer.route).map((layer) => layer.route.path);
    expect(paths).toEqual(expect.arrayContaining(['/verify-email', '/resend-verification']));
  });
});
