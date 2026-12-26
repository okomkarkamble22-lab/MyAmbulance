import http from 'http';
import jwt from 'jsonwebtoken';
import { io as clientIo } from 'socket.io-client';
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import app from '../app.js';
import { initializeSocket } from '../sockets/socket.js';
import { clearDriverRateLimit } from '../sockets/trackingSocket.js';
import { emitBookingEvent } from '../sockets/realtimeEvents.js';
import environment from '../config/environment.js';
import User, { USER_ROLES } from '../models/User.js';
import Booking from '../models/Booking.js';
import Driver from '../models/Driver.js';
import Ambulance from '../models/Ambulance.js';
import Hospital from '../models/Hospital.js';
import Location from '../models/Location.js';

describe('Socket.IO authentication, authorization, tracking, and lifecycle events', () => {
  let server;
  let io;
  let url;
  const id = () => new mongoose.Types.ObjectId();
  const tokenFor = (userId, options = {}) => jwt.sign({ sub: userId.toString() }, environment.jwtSecret, options);
  const openClients = [];

  const connect = (token) => new Promise((resolve, reject) => {
    const client = clientIo(url, {
      ...(token !== undefined ? { auth: { token } } : {}),
      transports: ['websocket'],
      reconnection: false
    });
    client.once('connect', () => {
      openClients.push(client);
      resolve(client);
    });
    client.once('connect_error', (error) => {
      client.close();
      reject(error);
    });
  });

  const emitAck = (client, event, ...args) => new Promise((resolve) => {
    client.emit(event, ...args, resolve);
  });

  const waitForEvent = (client, event, timeoutMs = 1500) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      client.off(event, handler);
      reject(new Error(`Timed out waiting for event "${event}"`));
    }, timeoutMs);
    const handler = (payload) => {
      clearTimeout(timer);
      resolve(payload);
    };
    client.once(event, handler);
  });

  const mockSelect = (value) => Object.assign(Promise.resolve(value), {
    select: jest.fn().mockReturnValue(Object.assign(Promise.resolve(value), {
      lean: jest.fn().mockResolvedValue(value)
    })),
    lean: jest.fn().mockResolvedValue(value)
  });

  beforeAll(async () => {
    server = http.createServer(app);
    io = initializeSocket(server);
    await new Promise((resolve) => server.listen(0, resolve));
    url = `http://127.0.0.1:${server.address().port}`;
  });

  afterEach(() => {
    while (openClients.length) {
      const client = openClients.pop();
      if (client.connected || client.active) client.close();
    }
    clearDriverRateLimit();
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await new Promise((resolve) => io.close(() => server.close(resolve)));
  });

  test('rejects missing, invalid, and expired JWTs before connection', async () => {
    await expect(connect(undefined)).rejects.toMatchObject({ message: 'Authentication required' });
    await expect(connect('not-a-jwt')).rejects.toMatchObject({ message: 'jwt malformed' });
    const expired = tokenFor(id(), { expiresIn: -1 });
    await expect(connect(expired)).rejects.toMatchObject({ message: 'Authentication expired' });
  });

  test('rejects inactive accounts and tokens issued before passwordChangedAt', async () => {
    const userId = id();
    jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, role: USER_ROLES.PATIENT, isActive: false });
    await expect(connect(tokenFor(userId))).rejects.toMatchObject({ message: 'Account is unavailable' });

    jest.spyOn(User, 'findById').mockResolvedValue({
      _id: userId,
      role: USER_ROLES.PATIENT,
      isActive: true,
      passwordChangedAt: new Date(Date.now() + 60_000)
    });
    await expect(connect(tokenFor(userId))).rejects.toMatchObject({ message: 'Session expired' });
  });

  test('allows only the owning User to join a booking room', async () => {
    const patientId = id();
    const ownBooking = id();
    const otherBooking = id();
    jest.spyOn(User, 'findById').mockResolvedValue({ _id: patientId, role: USER_ROLES.PATIENT, isActive: true });
    jest.spyOn(Booking, 'findById').mockImplementation((bookingId) => Promise.resolve({
      _id: bookingId,
      user: bookingId.toString() === ownBooking.toString() ? patientId : id()
    }));
    jest.spyOn(Location, 'findOne').mockReturnValue({ sort: jest.fn().mockResolvedValue(null) });

    const client = await connect(tokenFor(patientId));
    await expect(emitAck(client, 'booking:join', ownBooking.toString())).resolves.toMatchObject({ ok: true });
    await expect(emitAck(client, 'booking:join', otherBooking.toString())).resolves.toMatchObject({ ok: false });
    await expect(emitAck(client, 'booking:join', 'invalid-id')).resolves.toMatchObject({ ok: false });
  });

  test('emits tracking:location and tracking:stale snapshots when joining a stale booking', async () => {
    const patientId = id();
    const bookingId = id();
    const staleAt = new Date(Date.now() - 120_000);
    jest.spyOn(User, 'findById').mockResolvedValue({ _id: patientId, role: USER_ROLES.PATIENT, isActive: true });
    jest.spyOn(Booking, 'findById').mockResolvedValue({ _id: bookingId, user: patientId });
    jest.spyOn(Location, 'findOne').mockReturnValue({
      sort: jest.fn().mockResolvedValue({
        location: { coordinates: [73.85, 18.52] },
        recordedAt: staleAt,
        accuracy: 12
      })
    });

    const client = await connect(tokenFor(patientId));
    const stalePromise = waitForEvent(client, 'tracking:stale');
    const locationPromise = waitForEvent(client, 'tracking:location');
    const ack = await emitAck(client, 'booking:join', bookingId.toString());

    expect(ack).toMatchObject({ ok: true, bookingId: bookingId.toString() });
    await expect(stalePromise).resolves.toMatchObject({ bookingId: bookingId.toString() });
    await expect(locationPromise).resolves.toMatchObject({
      bookingId: bookingId.toString(),
      latitude: 18.52,
      longitude: 73.85,
      isStale: true
    });
  });

  test('allows only assigned Driver to join a booking room', async () => {
    const driverUserId = id();
    const driverId = id();
    const assignedBooking = id();
    const otherBooking = id();

    jest.spyOn(User, 'findById').mockResolvedValue({ _id: driverUserId, role: USER_ROLES.DRIVER, isActive: true });
    jest.spyOn(Driver, 'findOne').mockImplementation(() => mockSelect({ _id: driverId, user: driverUserId }));
    jest.spyOn(Booking, 'findById').mockImplementation((bookingId) => Promise.resolve({
      _id: bookingId,
      driver: bookingId.toString() === assignedBooking.toString() ? driverId : id()
    }));
    jest.spyOn(Location, 'findOne').mockReturnValue({ sort: jest.fn().mockResolvedValue(null) });

    const client = await connect(tokenFor(driverUserId));
    await expect(emitAck(client, 'booking:join', assignedBooking.toString())).resolves.toMatchObject({ ok: true });
    await expect(emitAck(client, 'booking:join', otherBooking.toString())).resolves.toMatchObject({ ok: false });
  });

  test('restricts admin:join strictly to ADMIN role', async () => {
    const patientId = id();
    const adminId = id();

    jest.spyOn(User, 'findById').mockImplementation((uid) => Promise.resolve({
      _id: uid,
      role: uid.toString() === adminId.toString() ? USER_ROLES.ADMIN : USER_ROLES.PATIENT,
      isActive: true
    }));

    const patientClient = await connect(tokenFor(patientId));
    await expect(emitAck(patientClient, 'admin:join')).resolves.toMatchObject({ ok: false });

    const adminClient = await connect(tokenFor(adminId));
    await expect(emitAck(adminClient, 'admin:join')).resolves.toMatchObject({ ok: true });
  });

  test('enforces Hospital ownership authorization on booking:join', async () => {
    const hospitalUserId = id();
    const ownedHospitalId = id();
    const otherHospitalId = id();
    const operatorBooking = id();
    const destBooking = id();
    const unrelatedBooking = id();

    jest.spyOn(User, 'findById').mockResolvedValue({ _id: hospitalUserId, role: USER_ROLES.HOSPITAL, isActive: true });
    jest.spyOn(Hospital, 'find').mockImplementation((query) => {
      if (!query._id) return mockSelect([{ _id: ownedHospitalId }]);
      const matchesOwned = query._id.$in.some((item) => item?.toString() === ownedHospitalId.toString());
      return mockSelect(matchesOwned ? [{ _id: ownedHospitalId }] : []);
    });
    jest.spyOn(Ambulance, 'findById').mockImplementation((ambId) => mockSelect({
      _id: ambId,
      hospital: ambId.toString() === operatorBooking.toString() ? ownedHospitalId : otherHospitalId
    }));
    jest.spyOn(Booking, 'findById').mockImplementation((bookingId) => {
      if (bookingId.toString() === operatorBooking.toString()) {
        return Promise.resolve({ _id: bookingId, ambulance: operatorBooking, destinationHospital: otherHospitalId });
      }
      if (bookingId.toString() === destBooking.toString()) {
        return Promise.resolve({ _id: bookingId, ambulance: unrelatedBooking, destinationHospital: ownedHospitalId });
      }
      return Promise.resolve({ _id: bookingId, ambulance: unrelatedBooking, destinationHospital: otherHospitalId });
    });
    jest.spyOn(Location, 'findOne').mockReturnValue({ sort: jest.fn().mockResolvedValue(null) });
    jest.spyOn(Hospital, 'exists').mockResolvedValue(false);

    const client = await connect(tokenFor(hospitalUserId));
    await expect(emitAck(client, 'booking:join', operatorBooking.toString())).resolves.toMatchObject({ ok: true });
    await expect(emitAck(client, 'booking:join', destBooking.toString())).resolves.toMatchObject({ ok: true });
    await expect(emitAck(client, 'booking:join', unrelatedBooking.toString())).resolves.toMatchObject({ ok: false });
  });

  test('rejects invalid coordinates, invalid telemetry, non-driver, and cross-ambulance updates', async () => {
    const driverUserId = id();
    const patientUserId = id();
    const driverId = id();
    const assignedAmbulance = id();
    const otherAmbulance = id();
    const bookingId = id();

    jest.spyOn(User, 'findById').mockImplementation((uid) => Promise.resolve({
      _id: uid,
      role: uid.toString() === driverUserId.toString() ? USER_ROLES.DRIVER : USER_ROLES.PATIENT,
      isActive: true
    }));
    jest.spyOn(Driver, 'findOne').mockImplementation(() => mockSelect({
      _id: driverId,
      user: driverUserId,
      assignedAmbulance,
      employmentStatus: 'ACTIVE',
      licenceVerificationStatus: 'VERIFIED'
    }));
    jest.spyOn(Booking, 'findById').mockResolvedValue({
      _id: bookingId,
      driver: driverId,
      ambulance: otherAmbulance,
      status: 'IN_PROGRESS'
    });
    const create = jest.spyOn(Location, 'create');

    const patientClient = await connect(tokenFor(patientUserId));
    await expect(emitAck(patientClient, 'driver:location:update', {
      bookingId: bookingId.toString(),
      ambulanceId: assignedAmbulance.toString(),
      latitude: 18.5,
      longitude: 73.8
    })).resolves.toMatchObject({ ok: false, statusCode: 403 });

    const driverClient = await connect(tokenFor(driverUserId));
    await expect(emitAck(driverClient, 'driver:location:update', null)).resolves.toMatchObject({ ok: false, statusCode: 400 });
    await expect(emitAck(driverClient, 'driver:location:update', {
      bookingId: bookingId.toString(),
      ambulanceId: assignedAmbulance.toString(),
      latitude: 181,
      longitude: 73.8
    })).resolves.toMatchObject({ ok: false, statusCode: 400 });
    await expect(emitAck(driverClient, 'driver:location:update', {
      bookingId: bookingId.toString(),
      ambulanceId: assignedAmbulance.toString(),
      latitude: 18.5,
      longitude: 73.8,
      accuracy: -5
    })).resolves.toMatchObject({ ok: false, statusCode: 400 });
    await expect(emitAck(driverClient, 'driver:location:update', {
      bookingId: bookingId.toString(),
      ambulanceId: assignedAmbulance.toString(),
      latitude: 18.5,
      longitude: 73.8
    })).resolves.toMatchObject({ ok: false, statusCode: 403 });
    expect(create).not.toHaveBeenCalled();
  });

  test('rejects location updates for PENDING, COMPLETED, and CANCELLED bookings', async () => {
    const driverUserId = id();
    const driverId = id();
    const ambulanceId = id();
    const bookingId = id();

    jest.spyOn(User, 'findById').mockResolvedValue({ _id: driverUserId, role: USER_ROLES.DRIVER, isActive: true });
    jest.spyOn(Driver, 'findOne').mockImplementation(() => mockSelect({
      _id: driverId,
      user: driverUserId,
      assignedAmbulance: ambulanceId,
      employmentStatus: 'ACTIVE',
      licenceVerificationStatus: 'VERIFIED'
    }));
    const create = jest.spyOn(Location, 'create');

    const driverClient = await connect(tokenFor(driverUserId));
    for (const status of ['PENDING', 'COMPLETED', 'CANCELLED', 'REJECTED']) {
      jest.spyOn(Booking, 'findById').mockResolvedValue({
        _id: bookingId,
        driver: driverId,
        ambulance: ambulanceId,
        status
      });
      await expect(emitAck(driverClient, 'driver:location:update', {
        bookingId: bookingId.toString(),
        ambulanceId: ambulanceId.toString(),
        latitude: 18.52,
        longitude: 73.85
      })).resolves.toMatchObject({ ok: false, statusCode: 409 });
    }
    expect(create).not.toHaveBeenCalled();
  });

  test('persists, rate-limits, and broadcasts valid driver location updates to authorized subscribers only', async () => {
    const patientId = id();
    const outsiderId = id();
    const adminId = id();
    const driverUserId = id();
    const driverId = id();
    const ambulanceId = id();
    const bookingId = id();

    jest.spyOn(User, 'findById').mockImplementation((uid) => {
      if (uid.toString() === driverUserId.toString()) return Promise.resolve({ _id: uid, role: USER_ROLES.DRIVER, isActive: true });
      if (uid.toString() === adminId.toString()) return Promise.resolve({ _id: uid, role: USER_ROLES.ADMIN, isActive: true });
      return Promise.resolve({ _id: uid, role: USER_ROLES.PATIENT, isActive: true });
    });
    jest.spyOn(Driver, 'findOne').mockImplementation(() => mockSelect({
      _id: driverId,
      user: driverUserId,
      assignedAmbulance: ambulanceId,
      employmentStatus: 'ACTIVE',
      licenceVerificationStatus: 'VERIFIED'
    }));
    jest.spyOn(Booking, 'findById').mockResolvedValue({
      _id: bookingId,
      user: patientId,
      driver: driverId,
      ambulance: ambulanceId,
      status: 'IN_PROGRESS'
    });
    jest.spyOn(Location, 'findOne').mockReturnValue({ sort: jest.fn().mockResolvedValue(null) });
    jest.spyOn(Location, 'create').mockImplementation(async (doc) => ({
      ...doc,
      _id: id()
    }));

    const patientClient = await connect(tokenFor(patientId));
    const outsiderClient = await connect(tokenFor(outsiderId));
    const adminClient = await connect(tokenFor(adminId));
    const driverClient = await connect(tokenFor(driverUserId));

    await expect(emitAck(patientClient, 'booking:join', bookingId.toString())).resolves.toMatchObject({ ok: true });
    await expect(emitAck(outsiderClient, 'booking:join', bookingId.toString())).resolves.toMatchObject({ ok: false });

    const patientReceived = waitForEvent(patientClient, 'tracking:location');
    const adminReceived = waitForEvent(adminClient, 'tracking:location');
    const outsiderSpy = jest.fn();
    outsiderClient.on('tracking:location', outsiderSpy);

    const [firstAck, secondAck] = await Promise.all([
      emitAck(driverClient, 'driver:location:update', {
        bookingId: bookingId.toString(),
        ambulanceId: ambulanceId.toString(),
        latitude: 18.5204,
        longitude: 73.8567,
        accuracy: 15,
        heading: 90,
        speed: 12.5
      }),
      emitAck(driverClient, 'driver:location:update', {
        bookingId: bookingId.toString(),
        ambulanceId: ambulanceId.toString(),
        latitude: 18.5210,
        longitude: 73.8570
      })
    ]);

    expect(firstAck).toMatchObject({ ok: true });
    expect(secondAck).toMatchObject({ ok: false, statusCode: 429 });

    const patientPayload = await patientReceived;
    const adminPayload = await adminReceived;
    expect(patientPayload).toMatchObject({
      bookingId: bookingId.toString(),
      latitude: 18.5204,
      longitude: 73.8567,
      accuracy: 15,
      heading: 90,
      speed: 12.5,
      isStale: false
    });
    expect(adminPayload.bookingId).toBe(bookingId.toString());
    expect(outsiderSpy).not.toHaveBeenCalled();
  });

  test('broadcasts booking lifecycle events once to authorized user, driver, hospital, and admin rooms', async () => {
    const patientId = id();
    const driverUserId = id();
    const driverId = id();
    const hospitalUserId = id();
    const hospitalId = id();
    const ambulanceId = id();
    const bookingId = id();

    jest.spyOn(User, 'findById').mockImplementation((uid) => {
      if (uid.toString() === driverUserId.toString()) return Promise.resolve({ _id: uid, role: USER_ROLES.DRIVER, isActive: true });
      if (uid.toString() === hospitalUserId.toString()) return Promise.resolve({ _id: uid, role: USER_ROLES.HOSPITAL, isActive: true });
      return Promise.resolve({ _id: uid, role: USER_ROLES.PATIENT, isActive: true });
    });
    jest.spyOn(Driver, 'findOne').mockImplementation(() => mockSelect({ _id: driverId, user: driverUserId }));
    jest.spyOn(Hospital, 'find').mockImplementation(() => mockSelect([{ _id: hospitalId }]));
    jest.spyOn(Booking, 'findById').mockReturnValue(mockSelect({
      _id: bookingId,
      user: patientId,
      driver: driverId,
      ambulance: ambulanceId,
      destinationHospital: hospitalId
    }));
    jest.spyOn(Ambulance, 'findById').mockReturnValue(mockSelect({ _id: ambulanceId, hospital: hospitalId }));

    const patientClient = await connect(tokenFor(patientId));
    const driverClient = await connect(tokenFor(driverUserId));
    const hospitalClient = await connect(tokenFor(hospitalUserId));

    const statusCounts = { patient: 0, driver: 0, hospital: 0 };
    patientClient.on('booking:status', () => { statusCounts.patient += 1; });
    driverClient.on('booking:status', () => { statusCounts.driver += 1; });
    hospitalClient.on('booking:status', () => { statusCounts.hospital += 1; });

    const patientSpecific = waitForEvent(patientClient, 'booking:accepted');
    const statusEvent = waitForEvent(driverClient, 'booking:status');
    const hospitalEvent = waitForEvent(hospitalClient, 'booking:status');

    await emitBookingEvent({
      id: bookingId.toString(),
      bookingReference: 'MA-TEST-100',
      status: 'ACCEPTED',
      updatedAt: new Date().toISOString()
    }, 'accepted');

    await expect(patientSpecific).resolves.toMatchObject({ bookingId: bookingId.toString(), status: 'ACCEPTED' });
    await expect(statusEvent).resolves.toMatchObject({ bookingId: bookingId.toString(), status: 'ACCEPTED' });
    await expect(hospitalEvent).resolves.toMatchObject({ bookingId: bookingId.toString(), status: 'ACCEPTED' });

    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(statusCounts).toEqual({ patient: 1, driver: 1, hospital: 1 });
  });
});
