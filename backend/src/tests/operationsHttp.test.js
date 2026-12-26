import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { jest } from '@jest/globals';
import app from '../app.js';
import User, { USER_ROLES } from '../models/User.js';
import environment from '../config/environment.js';
import adminService from '../services/adminService.js';
import driverService from '../services/driverService.js';
import trackingService from '../services/trackingService.js';

describe('Driver, Admin and Tracking HTTP integration', () => {
  let server;
  let baseUrl;
  const id = new mongoose.Types.ObjectId();
  const tokenFor = (userId) => jwt.sign({ sub: userId.toString() }, environment.jwtSecret, { expiresIn: '5m' });
  const requestFor = (user, options = {}) => {
    jest.spyOn(User, 'findById').mockResolvedValue(user);
    return { ...options, headers: { ...(options.headers || {}), Authorization: `Bearer ${tokenFor(user._id)}`, Origin: 'http://localhost:5173' } };
  };

  beforeAll(async () => { server = app.listen(0); await new Promise((resolve) => server.once('listening', resolve)); baseUrl = `http://127.0.0.1:${server.address().port}/api`; });
  afterAll(async () => { await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())); });
  afterEach(() => jest.restoreAllMocks());

  test('Driver profile is protected by the DRIVER role', async () => {
    const profile = jest.spyOn(driverService, 'getDriverProfile').mockResolvedValue({ id: id.toString(), displayName: 'Driver One' });
    const driver = await fetch(`${baseUrl}/drivers/me`, requestFor({ _id: id, role: USER_ROLES.DRIVER, isActive: true }));
    expect(driver.status).toBe(200);
    expect((await driver.json()).data.driver.displayName).toBe('Driver One');
    expect(profile).toHaveBeenCalled();

    const patient = await fetch(`${baseUrl}/drivers/me`, requestFor({ _id: id, role: USER_ROLES.PATIENT, isActive: true }));
    expect(patient.status).toBe(403);
  });

  test('Admin endpoints reject non-admins and expose the real overview service', async () => {
    const overview = jest.spyOn(adminService, 'getOverview').mockResolvedValue({ users: 2, bookings: 1 });
    const admin = await fetch(`${baseUrl}/admin/overview`, requestFor({ _id: id, role: USER_ROLES.ADMIN, isActive: true }));
    expect(admin.status).toBe(200);
    expect((await admin.json()).data.overview.users).toBe(2);
    expect(overview).toHaveBeenCalled();

    const driver = await fetch(`${baseUrl}/admin/overview`, requestFor({ _id: id, role: USER_ROLES.DRIVER, isActive: true }));
    expect(driver.status).toBe(403);
  });

  test('Tracking location endpoint validates fields before invoking the service', async () => {
    const record = jest.spyOn(trackingService, 'recordLocation').mockResolvedValue({ location: { latitude: 18.5, longitude: 73.8 } });
    const driver = { _id: id, role: USER_ROLES.DRIVER, isActive: true };
    const invalid = await fetch(`${baseUrl}/tracking/location`, requestFor(driver, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ambulanceId: 'bad', latitude: 18.5, longitude: 73.8 }) }));
    expect(invalid.status).toBe(400);
    expect(record).not.toHaveBeenCalled();
    const valid = await fetch(`${baseUrl}/tracking/location`, requestFor(driver, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ambulanceId: id.toString(), latitude: 18.5, longitude: 73.8 }) }));
    expect(valid.status).toBe(201);
    expect(record).toHaveBeenCalledWith(driver, expect.objectContaining({ ambulanceId: id.toString() }));
  });
});
