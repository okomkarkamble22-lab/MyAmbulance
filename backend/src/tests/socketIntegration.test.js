import http from 'http';
import jwt from 'jsonwebtoken';
import { io as clientIo } from 'socket.io-client';
import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import app from '../app.js';
import { initializeSocket } from '../sockets/socket.js';
import environment from '../config/environment.js';
import User, { USER_ROLES } from '../models/User.js';
import Booking from '../models/Booking.js';
import Driver from '../models/Driver.js';
import Location from '../models/Location.js';

describe('Socket.IO authentication and authorization', () => {
  let server;
  let io;
  let url;
  const id = () => new mongoose.Types.ObjectId();
  const tokenFor = (userId, options = {}) => jwt.sign({ sub: userId.toString() }, environment.jwtSecret, options);

  beforeAll(async () => {
    server = http.createServer(app);
    io = initializeSocket(server);
    await new Promise((resolve) => server.listen(0, resolve));
    url = `http://127.0.0.1:${server.address().port}`;
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => { await new Promise((resolve) => io.close(() => server.close(resolve))); });

  const connect = (token) => new Promise((resolve, reject) => {
    const client = clientIo(url, { auth: { token }, transports: ['websocket'], reconnection: false });
    client.once('connect', () => resolve(client));
    client.once('connect_error', (error) => { client.close(); reject(error); });
  });

  test('rejects invalid and expired JWTs before connection', async () => {
    await expect(connect('not-a-jwt')).rejects.toMatchObject({ message: 'jwt malformed' });
    const expired = tokenFor(id(), { expiresIn: -1 });
    await expect(connect(expired)).rejects.toMatchObject({ message: 'Authentication expired' });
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
    const join = (bookingId) => new Promise((resolve) => client.emit('booking:join', bookingId.toString(), resolve));
    await expect(join(ownBooking)).resolves.toMatchObject({ ok: true });
    await expect(join(otherBooking)).resolves.toMatchObject({ ok: false });
    client.close();
  });

  test('rejects invalid coordinates and cross-ambulance Driver updates', async () => {
    const userId = id();
    const driverId = id();
    const assignedAmbulance = id();
    const otherAmbulance = id();
    const bookingId = id();
    jest.spyOn(User, 'findById').mockResolvedValue({ _id: userId, role: USER_ROLES.DRIVER, isActive: true });
    jest.spyOn(Driver, 'findOne').mockReturnValue({ select: jest.fn().mockResolvedValue({ _id: driverId, user: userId, assignedAmbulance, employmentStatus: 'ACTIVE', licenceVerificationStatus: 'VERIFIED' }) });
    jest.spyOn(Booking, 'findById').mockResolvedValue({ _id: bookingId, driver: driverId, ambulance: otherAmbulance, status: 'IN_PROGRESS' });
    const create = jest.spyOn(Location, 'create');
    const client = await connect(tokenFor(userId));
    const emitLocation = (payload) => new Promise((resolve) => client.emit('driver:location:update', payload, resolve));
    await expect(emitLocation({ bookingId: bookingId.toString(), ambulanceId: assignedAmbulance.toString(), latitude: 181, longitude: 73.8 })).resolves.toMatchObject({ ok: false });
    await expect(emitLocation({ bookingId: bookingId.toString(), ambulanceId: assignedAmbulance.toString(), latitude: 18.5, longitude: 73.8 })).resolves.toMatchObject({ ok: false });
    expect(create).not.toHaveBeenCalled();
    client.close();
  });
});
