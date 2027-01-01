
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
    _id: '507f1f77bcf86cd799439011',
    role: 'ADMIN',
    isActive: true,
    isVerified: true,
    passwordChangedAt: null
  };

  const hospitalUser = {
    _id: '507f1f77bcf86cd799439012',
    role: 'HOSPITAL',
    isActive: true,
    isVerified: true,
    passwordChangedAt: null
  };

  const patientUser = {
    _id: '507f1f77bcf86cd799439013',
    role: 'PATIENT',
    isActive: true,
    isVerified: true,
    passwordChangedAt: null
  };

  const driverUser = {
    _id: '507f1f77bcf86cd799439014',
    role: 'DRIVER',
    isActive: true,
    isVerified: true,
    passwordChangedAt: null
  };

  const createToken = (user) =>
    jwt.sign(
      { sub: user._id },
      environment.jwtSecret,
      { expiresIn: '5m' }
    );

  const authHeaders = (user) => ({
    Authorization: `Bearer ${createToken(user)}`
  });

  beforeAll(async () => {
    server = app.listen(0);

    await new Promise((resolve) => {
      server.once('listening', resolve);
    });

    baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  });

  afterAll(async () => {
    if (!server) return;

    await new Promise((resolve, reject) => {
      server.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });
  test.each([
    'longitude=200&latitude=20',
    'longitude=73.8567',
    'latitude=18.5204',
    'maxDistance=5000',
    'longitude=73.8567&latitude=18.5204&maxDistance=-1',
    'category=INVALID',
    'hospital=invalid-id'
  ])('available endpoint rejects invalid filters: %s', async (query) => {
    const serviceSpy = jest.spyOn(
      ambulanceService,
      'getAvailableAmbulances'
    );

    const response = await fetch(
      `${baseUrl}/ambulances/available?${query}`
    );

    expect(response.status).toBe(400);
    expect(serviceSpy).not.toHaveBeenCalled();
  });

  test('available endpoint accepts valid filters', async () => {
    const serviceSpy = jest
      .spyOn(ambulanceService, 'getAvailableAmbulances')
      .mockResolvedValue([]);

    const response = await fetch(
      `${baseUrl}/ambulances/available?longitude=73.8567&latitude=18.5204&category=BLS&maxDistance=5000`
    );

    expect(response.status).toBe(200);

    expect(serviceSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        longitude: 73.8567,
        latitude: 18.5204,
        category: 'BLS',
        maxDistance: 5000
      })
    );

    const body = await response.json();
    expect(body.success).toBe(true);
  });

  test('available endpoint accepts requests without coordinates', async () => {
    const serviceSpy = jest
      .spyOn(ambulanceService, 'getAvailableAmbulances')
      .mockResolvedValue([]);

    const response = await fetch(
      `${baseUrl}/ambulances/available`
    );

    expect(response.status).toBe(200);
    expect(serviceSpy).toHaveBeenCalled();
  });
  test('nearby search rejects invalid coordinates', async () => {
    const serviceSpy = jest.spyOn(
      ambulanceService,
      'searchNearbyAmbulances'
    );

    const response = await fetch(
      `${baseUrl}/ambulances/search?longitude=200&latitude=20`
    );

    expect(response.status).toBe(400);
    expect(serviceSpy).not.toHaveBeenCalled();
  });

  test('nearby search rejects missing coordinates', async () => {
    const serviceSpy = jest.spyOn(
      ambulanceService,
      'searchNearbyAmbulances'
    );

    const response = await fetch(
      `${baseUrl}/ambulances/search?category=BLS`
    );

    expect(response.status).toBe(400);
    expect(serviceSpy).not.toHaveBeenCalled();
  });

  test('nearby search accepts valid filters', async () => {
    const serviceSpy = jest
      .spyOn(ambulanceService, 'searchNearbyAmbulances')
      .mockResolvedValue({
        items: [],
        page: 1,
        limit: 20,
        total: 0
      });

    const response = await fetch(
      `${baseUrl}/ambulances/search?longitude=73.8567&latitude=18.5204&category=BLS`
    );

    expect(response.status).toBe(200);
    expect(serviceSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        longitude: 73.8567,
        latitude: 18.5204,
        category: 'BLS',
        radiusKm: 25
      })
    );

    const body = await response.json();

    expect(body.success).toBe(true);
    expect(body.data.items).toEqual([]);
  });

  test('public ambulance list is accessible without authentication', async () => {
    jest.spyOn(ambulanceService, 'listAmbulances').mockResolvedValue({
      items: [],
      page: 1,
      limit: 20,
      total: 0
    });

    const response = await fetch(`${baseUrl}/ambulances`);

    expect(response.status).toBe(200);

    const body = await response.json();

    expect(body.success).toBe(true);
    expect(body.data.items).toEqual([]);
  });

  test('public ambulance list accepts an authenticated patient', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue(patientUser);

    const serviceSpy = jest
      .spyOn(ambulanceService, 'listAmbulances')
      .mockResolvedValue({
        items: [],
        page: 1,
        limit: 20,
        total: 0
      });

    const response = await fetch(`${baseUrl}/ambulances?page=1&limit=10`, {
      headers: authHeaders(patientUser)
    });

    expect(response.status).toBe(200);
    expect(serviceSpy).toHaveBeenCalled();
  });

  test('ambulance registration rejects unauthenticated requests', async () => {
    const response = await fetch(`${baseUrl}/ambulances`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({})
    });

    expect(response.status).toBe(401);
  });

  test.each(['PATIENT', 'DRIVER'])(
    '%s cannot register an ambulance',
    async (role) => {
      const user = role === 'PATIENT' ? patientUser : driverUser;

      jest.spyOn(User, 'findById').mockResolvedValue(user);

      const response = await fetch(`${baseUrl}/ambulances`, {
        method: 'POST',
        headers: {
          ...authHeaders(user),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({})
      });

      expect(response.status).toBe(403);
    }
  );

  test('hospital users are allowed to reach ambulance registration validation', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue(hospitalUser);

    const response = await fetch(`${baseUrl}/ambulances`, {
      method: 'POST',
      headers: {
        ...authHeaders(hospitalUser),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({})
    });

    // The request passes role authorization and fails body validation.
    expect(response.status).toBe(400);
  });

  test('admin users are allowed to reach ambulance registration validation', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue(adminUser);

    const response = await fetch(`${baseUrl}/ambulances`, {
      method: 'POST',
      headers: {
        ...authHeaders(adminUser),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({})
    });

    expect(response.status).toBe(400);
  });

  test('ambulance status update rejects unauthenticated requests', async () => {
    const response = await fetch(
      `${baseUrl}/ambulances/507f1f77bcf86cd799439015/status`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ operationalStatus: 'READY' })
      }
    );

    expect(response.status).toBe(401);
  });

  test('ambulance status update rejects invalid status', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue(adminUser);

    const response = await fetch(
      `${baseUrl}/ambulances/507f1f77bcf86cd799439015/status`,
      {
        method: 'PATCH',
        headers: {
          ...authHeaders(adminUser),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ operationalStatus: 'INVALID' })
      }
    );

    expect(response.status).toBe(400);
  });

  test('ambulance availability update rejects patients', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue(patientUser);

    const response = await fetch(
      `${baseUrl}/ambulances/507f1f77bcf86cd799439015/availability`,
      {
        method: 'PATCH',
        headers: {
          ...authHeaders(patientUser),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ availabilityStatus: 'AVAILABLE' })
      }
    );

    expect(response.status).toBe(403);
  });

  test('ambulance availability update rejects invalid values', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue(driverUser);

    const response = await fetch(
      `${baseUrl}/ambulances/507f1f77bcf86cd799439015/availability`,
      {
        method: 'PATCH',
        headers: {
          ...authHeaders(driverUser),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ availabilityStatus: 'INVALID' })
      }
    );

    expect(response.status).toBe(400);
  });

  test('ambulance update rejects invalid ambulance IDs', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue(adminUser);

    const response = await fetch(`${baseUrl}/ambulances/invalid-id`, {
      method: 'PATCH',
      headers: {
        ...authHeaders(adminUser),
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ category: 'ALS' })
    });

    expect(response.status).toBe(400);
  });

  test('ambulance deactivation rejects unauthenticated requests', async () => {
    const response = await fetch(
      `${baseUrl}/ambulances/507f1f77bcf86cd799439015`,
      { method: 'DELETE' }
    );

    expect(response.status).toBe(401);
  });

  test('ambulance deactivation rejects patients', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue(patientUser);

    const response = await fetch(
      `${baseUrl}/ambulances/507f1f77bcf86cd799439015`,
      {
        method: 'DELETE',
        headers: authHeaders(patientUser)
      }
    );

    expect(response.status).toBe(403);
  });

  test('ambulance deactivation rejects invalid IDs', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue(adminUser);

    const response = await fetch(`${baseUrl}/ambulances/invalid-id`, {
      method: 'DELETE',
      headers: authHeaders(adminUser)
    });

    expect(response.status).toBe(400);
  });

  test('invalid JWT tokens are rejected on protected endpoints', async () => {
    const response = await fetch(`${baseUrl}/ambulances`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer invalid-token',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({})
    });

       expect(response.status).toBe(401);
  });

  const ambulanceId = '507f1f77bcf86cd799439015';

  test.each([
    ['PATCH', 'activate'],
    ['DELETE', 'permanent']
  ])('%s %s rejects unauthenticated requests', async (method, action) => {
    const response = await fetch(
      `${baseUrl}/ambulances/${ambulanceId}/${action}`,
      { method }
    );

    expect(response.status).toBe(401);
  });

  test.each(['PATIENT', 'DRIVER'])(
    '%s cannot activate an ambulance',
    async (role) => {
      const user = role === 'PATIENT' ? patientUser : driverUser;

      jest.spyOn(User, 'findById').mockResolvedValue(user);

      const response = await fetch(
        `${baseUrl}/ambulances/${ambulanceId}/activate`,
        {
          method: 'PATCH',
          headers: authHeaders(user)
        }
      );

      expect(response.status).toBe(403);
    }
  );

  test.each(['HOSPITAL', 'PATIENT', 'DRIVER'])(
    '%s cannot permanently delete an ambulance',
    async (role) => {
      const users = {
        HOSPITAL: hospitalUser,
        PATIENT: patientUser,
        DRIVER: driverUser
      };

      const user = users[role];

      jest.spyOn(User, 'findById').mockResolvedValue(user);

      const response = await fetch(
        `${baseUrl}/ambulances/${ambulanceId}/permanent`,
        {
          method: 'DELETE',
          headers: authHeaders(user)
        }
      );

      expect(response.status).toBe(403);
    }
  );

  test.each([
    ['PATCH', 'activate'],
    ['DELETE', 'permanent']
  ])('%s %s rejects invalid IDs', async (method, action) => {
    jest.spyOn(User, 'findById').mockResolvedValue(adminUser);

    const response = await fetch(
      `${baseUrl}/ambulances/invalid-id/${action}`,
      {
        method,
        headers: authHeaders(adminUser)
      }
    );

    expect(response.status).toBe(400);
  });

  test.each([
    ['PATCH', 'activate'],
    ['DELETE', 'permanent']
  ])('%s %s rejects unexpected body fields', async (method, action) => {
    jest.spyOn(User, 'findById').mockResolvedValue(adminUser);

    const response = await fetch(
      `${baseUrl}/ambulances/${ambulanceId}/${action}`,
      {
        method,
        headers: {
          ...authHeaders(adminUser),
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ unexpected: true })
      }
    );

    expect(response.status).toBe(400);
  });

  test.each(['ADMIN', 'HOSPITAL'])(
    '%s can reach ambulance activation service',
    async (role) => {
      const user = role === 'ADMIN' ? adminUser : hospitalUser;

      jest.spyOn(User, 'findById').mockResolvedValue(user);

      const serviceSpy = jest
        .spyOn(ambulanceService, 'activateAmbulance')
        .mockResolvedValue({
          id: ambulanceId,
          isActive: true,
          availabilityStatus: 'UNAVAILABLE'
        });

      const response = await fetch(
        `${baseUrl}/ambulances/${ambulanceId}/activate`,
        {
          method: 'PATCH',
          headers: authHeaders(user)
        }
      );

      expect(response.status).toBe(200);
      expect(serviceSpy).toHaveBeenCalledWith(ambulanceId, user);

      const body = await response.json();

      expect(body.success).toBe(true);
      expect(body.data.ambulance.isActive).toBe(true);
      expect(body.data.ambulance.availabilityStatus).toBe('UNAVAILABLE');
    }
  );

  test('admin can reach permanent deletion service', async () => {
    jest.spyOn(User, 'findById').mockResolvedValue(adminUser);

    const serviceSpy = jest
      .spyOn(ambulanceService, 'deleteAmbulance')
      .mockResolvedValue({
        id: ambulanceId,
        deleted: true
      });

    const response = await fetch(
      `${baseUrl}/ambulances/${ambulanceId}/permanent`,
      {
        method: 'DELETE',
        headers: authHeaders(adminUser)
      }
    );

    expect(response.status).toBe(200);
    expect(serviceSpy).toHaveBeenCalledWith(ambulanceId, adminUser);

    const body = await response.json();

    expect(body.success).toBe(true);
    expect(body.data.deleted).toBe(true);
  });
    test('available search accepts category without coordinates', async () => {
    const spy = jest.spyOn(
      ambulanceService,
      'getAvailableAmbulances'
    ).mockResolvedValue([]);

    const response = await fetch(
      `${baseUrl}/ambulances/available?category=BLS`
    );

    expect(response.status).toBe(200);
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ category: 'BLS' })
    );
  });

  test('invalid ambulance ids are rejected by route validation', async () => {
    const response = await fetch(
      `${baseUrl}/ambulances/not-an-id`
    );

    expect(response.status).toBe(400);
  });
  });