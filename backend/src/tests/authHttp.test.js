
import jwt from 'jsonwebtoken';
import { jest } from '@jest/globals';
import app from '../app.js';
import authService from '../services/authService.js';
import User from '../models/User.js';
import environment from '../config/environment.js';

// HTTP-level auth tests use the real Express stack and isolated mocked persistence,
// so they never connect to or mutate a development database.
describe('authentication HTTP integration', () => {
  let server;
  let baseUrl;

  beforeAll(async () => {
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  });

  afterAll(async () => {
    await new Promise((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve())
    );
  });

  afterEach(() => jest.restoreAllMocks());

  test('registration returns a verification-required response and does not issue an auth cookie', async () => {
    const register = jest.spyOn(authService, 'register').mockResolvedValue({
      user: { _id: 'patient-id', role: 'PATIENT', isVerified: false },
      verificationRequired: true,
      pendingApproval: false
    });

    const response = await fetch(`${baseUrl}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Patient',
        email: 'patient@example.com',
        phone: '9876543210',
        password: 'SafePassword123!',
        role: 'ADMIN'
      })
    });

    const body = await response.json();

    expect(response.status).toBe(201);

    expect(register).toHaveBeenCalledWith({
      name: 'Test Patient',
      email: 'patient@example.com',
      phone: '9876543210',
      password: 'SafePassword123!'
    });

    expect(body.data).toMatchObject({
      verificationRequired: true,
      user: {
        role: 'PATIENT',
        isVerified: false
      }
    });

    expect(response.headers.get('set-cookie')).toBeNull();
  });

  test('login issues an HTTP-only cookie that authenticates /me and logout clears it', async () => {
    const testUser = {
      _id: 'test-user-id',
      role: 'PATIENT',
      isActive: true,
      passwordChangedAt: null,
      toSafeObject: () => ({
        _id: 'test-user-id',
        role: 'PATIENT'
      })
    };

    // Use the same test JWT secret configured for the middleware.
    const token = jwt.sign(
      { sub: testUser._id },
      environment.jwtSecret,
      { expiresIn: '5m' }
    );

    jest.spyOn(authService, 'login').mockResolvedValue({
      user: testUser.toSafeObject(),
      token
    });

    jest.spyOn(User, 'findById').mockResolvedValue(testUser);

    const login = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'patient@example.com',
        password: 'SafePassword123!'
      })
    });

    expect(login.status).toBe(200);

    const cookie = login.headers.get('set-cookie');

    expect(cookie).toContain('HttpOnly');

    // Send the authentication cookie to the protected /me endpoint.
    const me = await fetch(`${baseUrl}/auth/me`, {
      headers: {
        Cookie: cookie.split(';')[0]
      }
    });

    expect(me.status).toBe(200);

    const meBody = await me.json();

    expect(meBody.data.user.role).toBe('PATIENT');

    // Logout clears the authentication cookie.
    const logout = await fetch(`${baseUrl}/auth/logout`, {
      method: 'POST'
    });

    expect(logout.status).toBe(200);
    expect(logout.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  test('validation errors do not echo submitted passwords or tokens', async () => {
    const secretValue = 'SensitivePassword-Example-123';

    const response = await fetch(`${baseUrl}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'invalid',
        password: secretValue
      })
    });

    const responseText = await response.text();

    expect(response.status).toBe(400);
    expect(responseText).not.toContain(secretValue);
    expect(responseText).not.toContain('value');
  });

  test('protected endpoints reject requests without a cookie or bearer token', async () => {
    const response = await fetch(`${baseUrl}/auth/me`);

    expect(response.status).toBe(401);
  });
});
