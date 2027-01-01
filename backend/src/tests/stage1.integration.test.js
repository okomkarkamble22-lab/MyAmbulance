
import http from 'http';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { io as ioClient } from 'socket.io-client';
import { jest } from '@jest/globals';
import app from '../app.js';
import environment from '../config/environment.js';
import { initializeSocket } from '../sockets/socket.js';
import User, { USER_ROLES } from '../models/User.js';
import Driver from '../models/Driver.js';
import Hospital from '../models/Hospital.js';
import Ambulance from '../models/Ambulance.js';
import Location from '../models/Location.js';
import Booking from '../models/Booking.js';
import Feedback from '../models/Feedback.js';
import Notification from '../models/Notification.js';
import { connectDatabase } from '../config/db.js';

jest.setTimeout(120000);

const testDatabaseName = () => {
  const parsed = new URL(environment.mongoUri);
  return decodeURIComponent(parsed.pathname.replace(/^\/+/, '')).split('/')[0];
};

const assertTestDatabase = () => {
  if (!/_test$/i.test(testDatabaseName())) {
    throw new Error('Stage 1 integration tests require a MongoDB database name ending in _test');
  }
};

const unique = (label) =>
  `${label}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}@stage1.test`;

const tokenFor = (user) =>
  jwt.sign({ sub: user._id.toString() }, environment.jwtSecret, { expiresIn: '10m' });

let server;
let ioServer;
let baseUrl;
let admin;
let patient;
let stageDriver;
let stageHospital;
let stageAmbulance;

const cleanup = {
  users: [],
  drivers: [],
  hospitals: [],
  ambulances: [],
  locations: [],
  bookings: []
};

const request = async (
  path,
  { token, method = 'GET', body, headers = {} } = {}
) => {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers
    },
    body: body ? JSON.stringify(body) : undefined
  });

  const json = await response.json().catch(() => ({}));
  return { status: response.status, body: json };
};

const waitForSocketEvent = (socket, event, timeout = 10000) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Timed out waiting for ${event}`)),
      timeout
    );

    socket.once(event, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });

    socket.once('connect_error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
  });

const registerDriver = async (email = unique('driver')) => {
  const result = await request('/api/auth/register/driver', {
    method: 'POST',
    body: {
      name: 'Stage One Driver',
      email,
      phone: '9000000001',
      password: 'StageOneDriver!123',
      displayName: 'Stage One Driver'
    }
  });

  expect(result.status).toBe(201);

  const user = await User.findOne({ email }).lean();
  cleanup.users.push(user._id);

  const driver = await Driver.findOne({ user: user._id })
    .select('+user +licenceVerificationStatus');

  cleanup.drivers.push(driver._id);

  return { user, driver };
};

const approveDriver = async (driverId) => {
  const result = await request(`/api/admin/drivers/${driverId}/verification`, {
    token: tokenFor(admin),
    method: 'PATCH',
    body: {
      licenceVerificationStatus: 'VERIFIED',
      employmentStatus: 'ACTIVE'
    }
  });

  expect(result.status).toBe(200);
};

const registerHospital = async (email = unique('hospital')) => {
  const suffix = email
    .split('@')[0]
    .replace(/[^a-z0-9]/gi, '')
    .slice(-12);

  const result = await request('/api/auth/register/hospital', {
    method: 'POST',
    body: {
      name: 'Stage One Hospital Owner',
      email,
      phone: '9000000002',
      password: 'StageOneHospital!123',
      hospitalName: `Stage One Hospital ${suffix}`,
      address: `${suffix} Test Road`,
      city: 'Pune',
      state: 'Maharashtra',
      postalCode: '411001',
      contactPhone: '+919000000002',
      publicEmail: email,
      latitude: 18.5204,
      longitude: 73.8567,
      services: ['Emergency']
    }
  });

  expect(result.status).toBe(201);

  const user = await User.findOne({ email }).lean();
  cleanup.users.push(user._id);

  const hospital = await Hospital.findOne({ ownerUser: user._id })
    .select('+ownerUser');

  cleanup.hospitals.push(hospital._id);

  return { user, hospital };
};

const approveHospital = async (hospitalId) => {
  const result = await request(`/api/hospitals/${hospitalId}/approval`, {
    token: tokenFor(admin),
    method: 'PATCH',
    body: { approvalStatus: 'APPROVED' }
  });

  expect(result.status).toBe(200);
};

const createAssignedAmbulance = async ({
  hospital,
  driver,
  token,
  registrationNumber
}) => {
  const created = await request('/api/ambulances', {
    token,
    method: 'POST',
    body: {
      registrationNumber,
      hospitalId: hospital._id.toString(),
      assignedDriver: driver._id.toString(),
      category: 'BLS',
      facilities: ['OXYGEN']
    }
  });

  if (created.status !== 201) {
    throw new Error(
      `Ambulance creation failed: ${
        created.body.message || 'unknown error'
      } ${JSON.stringify(created.body.details || '')}`
    );
  }

  const ambulance = await Ambulance.findOne({ registrationNumber });
  cleanup.ambulances.push(ambulance._id);

  const location = await Location.create({
    ambulance: ambulance._id,
    driver: driver._id,
    location: {
      type: 'Point',
      coordinates: [73.8567, 18.5204]
    },
    recordedAt: new Date()
  });

  cleanup.locations.push(location._id);

  expect(
    (
      await request(`/api/ambulances/${ambulance._id}/status`, {
        token,
        method: 'PATCH',
        body: { operationalStatus: 'READY' }
      })
    ).status
  ).toBe(200);

  expect(
    (
      await request(`/api/ambulances/${ambulance._id}/activate`, {
        token,
        method: 'PATCH'
      })
    ).status
  ).toBe(200);

  expect(
    (
      await request(`/api/ambulances/${ambulance._id}/availability`, {
        token,
        method: 'PATCH',
        body: { availabilityStatus: 'AVAILABLE' }
      })
    ).status
  ).toBe(200);

  return ambulance;
};

beforeAll(async () => {
  assertTestDatabase();
  await connectDatabase();

  admin = await User.findOne({
    email: 'test.admin@myambulance.test',
    role: USER_ROLES.ADMIN
  });

  patient = await User.findOne({
    email: 'test.user@myambulance.test',
    role: USER_ROLES.PATIENT
  });

  if (!admin || !patient) {
    throw new Error('Seed test accounts before running Stage 1 integration tests');
  }

  server = http.createServer(app);
  ioServer = initializeSocket(server);

  await new Promise((resolve) =>
    server.listen(0, '127.0.0.1', resolve)
  );

  baseUrl = `http://127.0.0.1:${server.address().port}`;

  stageDriver = await registerDriver();
  stageHospital = await registerHospital();
});

afterAll(async () => {
  if (ioServer) {
    await ioServer.close();
  }

  if (server) {
    await new Promise((resolve) => server.close(resolve));
  }

  const ids = (name) => ({ _id: { $in: cleanup[name] } });

  await Feedback.deleteMany({ booking: { $in: cleanup.bookings } });
  await Notification.deleteMany({ booking: { $in: cleanup.bookings } });
  await Location.deleteMany({ booking: { $in: cleanup.bookings } });

  if (cleanup.bookings.length) {
    await Booking.deleteMany(ids('bookings'));
  }

  if (cleanup.locations.length) {
    await Location.deleteMany(ids('locations'));
  }

  if (cleanup.ambulances.length) {
    await Ambulance.deleteMany(ids('ambulances'));
  }

  if (cleanup.drivers.length) {
    await Driver.deleteMany(ids('drivers'));
  }

  if (cleanup.hospitals.length) {
    await Hospital.deleteMany(ids('hospitals'));
  }

  if (cleanup.users.length) {
    await User.deleteMany(ids('users'));
  }

  await mongoose.disconnect();
});

test(
  'new Driver and Hospital remain pending until Admin approval and Admin is not public-registration role',
  async () => {
    expect(stageDriver.user.isActive).toBe(false);
    expect(stageHospital.user.isActive).toBe(false);
    expect(stageHospital.hospital.approvalStatus).toBe('PENDING');

    const attemptedAdmin = await request('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Public Admin Attempt',
        email: unique('admin-attempt'),
        phone: '9000000003',
        password: 'StageOneAdmin!123',
        role: 'ADMIN'
      }
    });

    expect(attemptedAdmin.status).toBe(400);
  }
);

test(
  'approved Hospital can assign a verified Driver and public search excludes unbookable ambulances',
  async () => {
    await approveDriver(stageDriver.driver._id);
    await approveHospital(stageHospital.hospital._id);

    stageAmbulance = await createAssignedAmbulance({
      hospital: stageHospital.hospital,
      driver: stageDriver.driver,
      token: tokenFor(stageHospital.user),
      registrationNumber: `STAGE-${Date.now()}-A`
    });

    const search = await request(
      '/api/ambulances/search?latitude=18.5204&longitude=73.8567&category=BLS&facility=OXYGEN'
    );

    expect(search.status).toBe(200);

    expect(
      search.body.data.items.some(
        (item) => item.id === stageAmbulance._id.toString()
      )
    ).toBe(true);

    expect(
      search.body.data.items.every(
        (item) =>
          item.hospital?.approvalStatus === undefined ||
          item.hospital?.isActive === true
      )
    ).toBe(true);

    const forbidden = await request(
      `/api/ambulances/${stageAmbulance._id}`,
      {
        token: tokenFor(
          await User.findOne({
            email: 'test.hospital@myambulance.test'
          })
        ),
        method: 'PATCH',
        body: {
          assignedDriver: stageDriver.driver._id.toString()
        }
      }
    );

    expect(forbidden.status).toBe(403);
  }
);

test(
  'dispatch offer survives driver list refresh, reaches the driver room, and User sees acceptance',
  async () => {
    const driver = stageDriver;
    const hospital = stageHospital;
    const ambulance = stageAmbulance;

    const driverSocket = ioClient(baseUrl, {
      auth: {
        token: tokenFor(await User.findById(driver.user._id))
      }
    });

    const userSocket = ioClient(baseUrl, {
      auth: { token: tokenFor(patient) }
    });

    try {
      await Promise.all([
        waitForSocketEvent(driverSocket, 'connect'),
        waitForSocketEvent(userSocket, 'connect')
      ]);

      const offerPromise = waitForSocketEvent(
        driverSocket,
        'dispatch:offer'
      );

      const created = await request('/api/bookings', {
        token: tokenFor(patient),
        method: 'POST',
        headers: {
          'Idempotency-Key': `stage1-${Date.now()}-b`
        },
        body: {
          ambulanceId: ambulance._id.toString(),
          destinationHospitalId: hospital.hospital._id.toString(),
          pickup: {
            description: 'Stage One pickup',
            latitude: 18.5204,
            longitude: 73.8567
          },
          requestedCategory: 'BLS',
          requiredFacilities: ['OXYGEN']
        }
      });

      expect(created.status).toBe(201);

      const bookingId = created.body.data.booking.id;
      cleanup.bookings.push(bookingId);

      const offer = await offerPromise;
      expect(offer.bookingId).toBe(bookingId);

      const refreshedList = await request('/api/bookings', {
        token: tokenFor(await User.findById(driver.user._id))
      });

      expect(refreshedList.status).toBe(200);

      expect(
        refreshedList.body.data.items.some(
          (item) => item.id === bookingId && item.status === 'PENDING'
        )
      ).toBe(true);

      const acceptedPromise = waitForSocketEvent(
        userSocket,
        'booking:accepted'
      );

      const accepted = await request(
        `/api/bookings/${bookingId}/accept`,
        {
          token: tokenFor(await User.findById(driver.user._id)),
          method: 'PATCH'
        }
      );

      expect(accepted.status).toBe(200);
      expect(accepted.body.data.booking.status).toBe('ACCEPTED');
      expect((await acceptedPromise).bookingId).toBe(bookingId);

      const cancelled = await request(
        `/api/bookings/${bookingId}/cancel`,
        {
          token: tokenFor(patient),
          method: 'PATCH',
          body: { reason: 'Stage test cleanup' }
        }
      );

      expect(cancelled.status).toBe(200);
    } finally {
      driverSocket.disconnect();
      userSocket.disconnect();
    }
  }
);

test(
  'two Drivers cannot both accept one pending offer',
  async () => {
    const first = stageDriver;
    const hospital = stageHospital;
    const ambulance = stageAmbulance;

    const driverSocket = ioClient(baseUrl, {
      auth: {
        token: tokenFor(await User.findById(first.user._id))
      }
    });

    try {
      await waitForSocketEvent(driverSocket, 'connect');

      const secondUser = await User.findOne({
        email: 'test.driver@myambulance.test'
      });

      const second = {
        user: secondUser,
        driver: await Driver.findOne({
          user: secondUser._id
        }).select('+user +licenceVerificationStatus')
      };

      const created = await request('/api/bookings', {
        token: tokenFor(patient),
        method: 'POST',
        headers: {
          'Idempotency-Key': `stage1-${Date.now()}-c`
        },
        body: {
          ambulanceId: ambulance._id.toString(),
          destinationHospitalId: hospital.hospital._id.toString(),
          pickup: {
            description: 'Concurrent acceptance pickup',
            latitude: 18.5204,
            longitude: 73.8567
          },
          requestedCategory: 'BLS',
          requiredFacilities: ['OXYGEN']
        }
      });

      expect(created.status).toBe(201);

      const bookingId = created.body.data.booking.id;
      cleanup.bookings.push(bookingId);

      const [one, two] = await Promise.all([
        request(`/api/bookings/${bookingId}/accept`, {
          token: tokenFor(await User.findById(first.user._id)),
          method: 'PATCH'
        }),
        request(`/api/bookings/${bookingId}/accept`, {
          token: tokenFor(await User.findById(second.user._id)),
          method: 'PATCH'
        })
      ]);

      expect(
        [one.status, two.status].filter((status) => status === 200)
      ).toHaveLength(1);

      expect(
        [one.status, two.status].every(
          (status) => [200, 404, 409].includes(status)
        )
      ).toBe(true);

      const driverToken = tokenFor(first.user);
      const userToken = tokenFor(patient);

      const progress = (status) =>
        request(`/api/bookings/${bookingId}/status`, {
          token: driverToken,
          method: 'PATCH',
          body: { status }
        });

      const gps = await request('/api/tracking/location', {
        token: driverToken,
        method: 'POST',
        body: {
          bookingId,
          ambulanceId: ambulance._id.toString(),
          latitude: 18.52,
          longitude: 73.85
        }
      });

      expect(gps.status).toBe(201);

      const snapshot = await request(
        `/api/tracking/bookings/${bookingId}/location`,
        { token: userToken }
      );

      expect(snapshot.body.data.location.latitude).toBe(18.52);

      for (const status of ['ARRIVED', 'IN_PROGRESS', 'COMPLETED']) {
        expect(
          (await progress(status)).body.data.booking.status
        ).toBe(status);
      }

      expect(
        (await Ambulance.findById(ambulance._id)).availabilityStatus
      ).toBe('AVAILABLE');

      const rate = () =>
        request('/api/feedback', {
          token: userToken,
          method: 'POST',
          body: {
            bookingId,
            rating: 5,
            comment: 'Demo trip completed'
          }
        });

      expect((await rate()).status).toBe(201);
      expect((await rate()).status).toBe(409);
    } finally {
      driverSocket.disconnect();
    }
  }
);
