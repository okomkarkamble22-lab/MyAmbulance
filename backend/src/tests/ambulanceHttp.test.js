
import { jest } from '@jest/globals';
import jwt from 'jsonwebtoken';
import app from '../app.js';
import User from '../models/User.js';
import environment from '../config/environment.js';
import ambulanceService from '../services/ambulanceService.js';

describe('Ambulance HTTP integration', () => {
  let server;
  let baseUrl;

  const adminUser = {
    _id: 'admin-test-id',
    role: 'ADMIN',
    isActive: true,
    passwordChangedAt: null
  };

  const patientUser = {
    _id: 'patient-test-id',
    role: 'PATIENT',
    isActive: true,
    passwordChangedAt: null
  };

  const createToken = (user) =>
    jwt.sign(
      { sub: user._id },
      environment.jwtSecret,
      { expiresIn: '5m' }
    );

  beforeAll(async () => {
    server = app.listen(0);

    await new Promise((resolve) =>
      server.once('listening', resolve)
    );

    baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  });

  afterAll(async () => {
    await new Promise((resolve, reject) =>
      server.close((error) =>
        error ? reject(error) : resolve()
      )
    );
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('available ambulance search rejects invalid query parameters', async () => {
    const serviceSpy = jest.spyOn(
      ambulanceService,
      'getAvailableAmbulances'
    );

    const response = await fetch(
      `${baseUrl}/ambulances/available?longitude=200&latitude=20`
    );

    expect(response.status).toBe(400);
    expect(serviceSpy).not.toHaveBeenCalled();
  });

  test('available ambulance search accepts valid filters', async () => {
    const serviceSpy = jest
      .spyOn(ambulanceService, 'getAvailableAmbulances')
      .mockResolvedValue([]);

    const response = await fetch(
      `${baseUrl}/ambulances/available?category=BLS`
    );

    expect(response.status).toBe(200);
    expect(serviceSpy).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'BLS' })
    );

    const body = await response.json();

    expect(body.success).toBe(true);
    expect(body.data).toEqual([]);
  });

  test('ambulance management rejects unauthenticated requests', async () => {
    const response = await fetch(
      `${baseUrl}/ambulances`
    );

    expect(response.status).toBe(401);
  });

  test('ambulance management rejects authenticated non-admin users', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue(patientUser);

    const token = createToken(patientUser);

    const response = await fetch(
      `${baseUrl}/ambulances`,
      {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );

    expect(response.status).toBe(403);
  });
    test.each(['DRIVER', 'HOSPITAL'])(
    '%s users cannot access ambulance management endpoints',
    async (role) => {
      const user = {
        _id: `${role.toLowerCase()}-test-id`,
        role,
        isActive: true,
        passwordChangedAt: null
      };

      jest.spyOn(User, 'findById').mockResolvedValue(user);

      const token = createToken(user);
      const response = await fetch(`${baseUrl}/ambulances`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      expect(response.status).toBe(403);
    }
  );

  test('ambulance management rejects invalid JWT tokens', async () => {
    const response = await fetch(`${baseUrl}/ambulances`, {
      headers: { Authorization: 'Bearer invalid-token' }
    });

    expect(response.status).toBe(401);
  });
  test('admin users can access ambulance management endpoints', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue(adminUser);

    const serviceSpy = jest
      .spyOn(ambulanceService, 'getAllAmbulances')
      .mockResolvedValue({
        ambulances: [],
        pagination: {
          page: 1,
          limit: 10,
          total: 0,
          totalPages: 0
        }
      });

    const token = createToken(adminUser);

    const response = await fetch(
      `${baseUrl}/ambulances?page=1&limit=10`,
      {
        headers: {
          Authorization: `Bearer ${token}`
        }
      }
    );

    expect(response.status).toBe(200);
    expect(serviceSpy).toHaveBeenCalled();

    const body = await response.json();

    expect(body.success).toBe(true);
    expect(body.data).toEqual([]);
    expect(body.pagination).toBeDefined();
  });
});
