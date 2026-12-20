import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { jest } from '@jest/globals';
import app from '../app.js';
import User, { USER_ROLES } from '../models/User.js';
import environment from '../config/environment.js';
import hospitalService from '../services/hospitalService.js';
import ambulanceService from '../services/ambulanceService.js';
import bookingService from '../services/bookingService.js';

const hospitalUserId = new mongoose.Types.ObjectId();
const hospitalId = new mongoose.Types.ObjectId();
const ambulanceId = new mongoose.Types.ObjectId();
const origin = 'http://localhost:5173';

describe('Hospital and Ambulance HTTP routes', () => {
  let server;
  let baseUrl;

  beforeAll(async () => {
    server = app.listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${server.address().port}/api`;
  });

  afterAll(async () => {
    await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  });

  afterEach(() => jest.restoreAllMocks());

  const tokenFor = (id) => jwt.sign({ sub: id.toString() }, environment.jwtSecret, { expiresIn: '5m' });
  const userRequest = (user, options = {}) => {
    jest.spyOn(User, 'findById').mockResolvedValue(user);
    return {
      ...options,
      headers: {
        ...(options.headers || {}),
        Authorization: `Bearer ${tokenFor(user._id)}`,
        Origin: origin
      }
    };
  };

  test('public Hospital and Ambulance lists are mounted and accessible without login', async () => {
    const listHospitals = jest.spyOn(hospitalService, 'listHospitals').mockResolvedValue({ items: [], page: 1, limit: 20, total: 0 });
    const listAmbulances = jest.spyOn(ambulanceService, 'listAmbulances').mockResolvedValue({ items: [], page: 1, limit: 20, total: 0 });

    const hospitalResponse = await fetch(`${baseUrl}/hospitals?city=Pune`);
    const ambulanceResponse = await fetch(`${baseUrl}/ambulances?category=BLS`);

    expect(hospitalResponse.status).toBe(200);
    expect((await hospitalResponse.json()).success).toBe(true);
    expect(listHospitals).toHaveBeenCalledWith(undefined, expect.objectContaining({ city: 'Pune' }));
    expect(ambulanceResponse.status).toBe(200);
    expect(listAmbulances).toHaveBeenCalledWith(undefined, expect.objectContaining({ category: 'BLS' }));
  });

  test('public search routes validate coordinates and mount the nearby search handler', async () => {
    const search = jest.spyOn(ambulanceService, 'searchNearbyAmbulances').mockResolvedValue({ items: [], page: 1, limit: 20, total: 0 });
    const invalid = await fetch(`${baseUrl}/ambulances/search?latitude=181&longitude=20`);
    expect(invalid.status).toBe(400);
    expect(search).not.toHaveBeenCalled();

    const valid = await fetch(`${baseUrl}/ambulances/search?latitude=18.5&longitude=73.8&radiusKm=12&category=ALS&facility=OXYGEN`);
    expect(valid.status).toBe(200);
    expect((await valid.json()).success).toBe(true);
    expect(search).toHaveBeenCalledWith(expect.objectContaining({ latitude: 18.5, longitude: 73.8, radiusKm: 12, category: 'ALS', facility: 'OXYGEN' }));

    const oneCoordinate = await fetch(`${baseUrl}/hospitals?latitude=18.5`);
    expect(oneCoordinate.status).toBe(400);
  });

  test('booking routes enforce authentication, role, request validation and response envelope', async () => {
    const anonymous = await fetch(`${baseUrl}/bookings`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: '{}' });
    expect(anonymous.status).toBe(401);

    const patient = { _id: hospitalUserId, role: USER_ROLES.PATIENT, isActive: true, isVerified: true };
    const create = jest.spyOn(bookingService, 'createBooking').mockResolvedValue({ id: ambulanceId.toString(), status: 'PENDING' });
    const invalid = await fetch(`${baseUrl}/bookings`, userRequest(patient, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pickup: { latitude: 200 } })
    }));
    expect(invalid.status).toBe(400);
    expect(create).not.toHaveBeenCalled();

    const payload = {
      ambulanceId: ambulanceId.toString(), destinationHospitalId: hospitalId.toString(), requestedCategory: 'ALS', requiredFacilities: ['OXYGEN'],
      pickup: { description: 'Main entrance', latitude: 18.52, longitude: 73.85 }
    };
    const response = await fetch(`${baseUrl}/bookings`, userRequest(patient, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': 'http-req-1' }, body: JSON.stringify(payload)
    }));
    expect(response.status).toBe(201);
    expect((await response.json()).data.booking.status).toBe('PENDING');
    expect(create).toHaveBeenCalledWith(patient, expect.objectContaining(payload), 'http-req-1');

    const driver = { _id: hospitalUserId, role: USER_ROLES.DRIVER, isActive: true };
    const forbidden = await fetch(`${baseUrl}/bookings`, userRequest(driver, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    }));
    expect(forbidden.status).toBe(403);
    expect(create).toHaveBeenCalledTimes(1);
  });

  test('protected mutations reject anonymous and PATIENT Users', async () => {
    const anonymous = await fetch(`${baseUrl}/hospitals`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: '{}'
    });
    expect(anonymous.status).toBe(401);

    const patient = { _id: hospitalUserId, role: USER_ROLES.PATIENT, isActive: true };
    const register = jest.spyOn(hospitalService, 'registerHospital');
    const response = await fetch(`${baseUrl}/hospitals`, userRequest(patient, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}'
    }));
    expect(response.status).toBe(403);
    expect(register).not.toHaveBeenCalled();
  });

  test('HOSPITAL User can reach registration and body owner overrides are rejected', async () => {
    const user = { _id: hospitalUserId, role: USER_ROLES.HOSPITAL, isActive: true };
    const register = jest.spyOn(hospitalService, 'registerHospital').mockResolvedValue({ id: hospitalId.toString(), name: 'City Hospital' });
    const payload = {
      name: 'City Hospital', address: '10 Main Road', city: 'Pune', state: 'Maharashtra',
      postalCode: '411001', contactPhone: '+912012345678', latitude: 18.52, longitude: 73.85,
      services: ['Emergency']
    };

    const created = await fetch(`${baseUrl}/hospitals`, userRequest(user, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload)
    }));
    expect(created.status).toBe(201);
    expect((await created.json()).data.hospital.name).toBe('City Hospital');
    expect(register).toHaveBeenCalledWith(user, expect.objectContaining(payload));

    const forbidden = await fetch(`${baseUrl}/hospitals`, userRequest(user, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...payload, ownerUser: hospitalUserId })
    }));
    expect(forbidden.status).toBe(400);
    expect(register).toHaveBeenCalledTimes(1);
  });

  test('ADMIN approval route is mounted and other roles cannot call it', async () => {
    const admin = { _id: hospitalUserId, role: USER_ROLES.ADMIN, isActive: true };
    const approval = jest.spyOn(hospitalService, 'updateHospitalApproval').mockResolvedValue({ id: hospitalId.toString(), approvalStatus: 'APPROVED' });
    const response = await fetch(`${baseUrl}/hospitals/${hospitalId}/approval`, userRequest(admin, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ approvalStatus: 'APPROVED' })
    }));
    expect(response.status).toBe(200);
    expect(approval).toHaveBeenCalledWith(hospitalId.toString(), 'APPROVED');

    const driver = { _id: hospitalUserId, role: USER_ROLES.DRIVER, isActive: true };
    const denied = await fetch(`${baseUrl}/hospitals/${hospitalId}/approval`, userRequest(driver, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ approvalStatus: 'APPROVED' })
    }));
    expect(denied.status).toBe(403);
    expect(approval).toHaveBeenCalledTimes(1);
  });

  test('ambulance registration validates enum values before calling the service', async () => {
    const admin = { _id: hospitalUserId, role: USER_ROLES.ADMIN, isActive: true };
    const register = jest.spyOn(ambulanceService, 'registerAmbulance');
    const response = await fetch(`${baseUrl}/ambulances`, userRequest(admin, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hospitalId, registrationNumber: 'A-100', category: 'INVALID', facilities: ['OXYGEN'] })
    }));
    expect(response.status).toBe(400);
    expect(register).not.toHaveBeenCalled();
    const body = await response.json();
    expect(body.message).toBe('Validation failed');
    expect(JSON.stringify(body)).not.toContain('INVALID');
  });

  test('domain duplicate-key errors do not use the account-email message', async () => {
    const admin = { _id: hospitalUserId, role: USER_ROLES.ADMIN, isActive: true };
    jest.spyOn(ambulanceService, 'registerAmbulance').mockRejectedValue({ code: 11000, keyPattern: { registrationNumber: 1 } });
    const response = await fetch(`${baseUrl}/ambulances`, userRequest(admin, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hospitalId, registrationNumber: 'A-102', category: 'BLS' })
    }));
    const body = await response.json();
    expect(response.status).toBe(409);
    expect(body.message).toBe('A record with these details already exists');
  });

  test('PATIENT cannot register or update Ambulance inventory', async () => {
    const patient = { _id: hospitalUserId, role: USER_ROLES.PATIENT, isActive: true };
    const register = jest.spyOn(ambulanceService, 'registerAmbulance');
    const response = await fetch(`${baseUrl}/ambulances`, userRequest(patient, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hospitalId, registrationNumber: 'A-101', category: 'BLS' })
    }));
    expect(response.status).toBe(403);
    expect(register).not.toHaveBeenCalled();
  });

  test('cookie-authenticated writes require a trusted Origin', async () => {
    const user = { _id: hospitalUserId, role: USER_ROLES.ADMIN, isActive: true };
    jest.spyOn(User, 'findById').mockResolvedValue(user);
    const token = tokenFor(user._id);
    const response = await fetch(`${baseUrl}/hospitals`, {
      method: 'POST',
      headers: { Cookie: `${environment.cookieName}=${encodeURIComponent(token)}`, 'Content-Type': 'application/json' },
      body: '{}'
    });
    expect(response.status).toBe(403);
  });
});
