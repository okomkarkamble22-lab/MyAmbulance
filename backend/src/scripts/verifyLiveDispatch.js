import crypto from 'crypto';
import http from 'http';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { io as clientIo } from 'socket.io-client';
import app from '../app.js';
import environment from '../config/environment.js';
import { initializeSocket } from '../sockets/socket.js';
import { clearAllOfferTimers } from '../services/dispatchService.js';
import User, { USER_ROLES } from '../models/User.js';
import Hospital from '../models/Hospital.js';
import Driver from '../models/Driver.js';
import Ambulance from '../models/Ambulance.js';
import Booking from '../models/Booking.js';
import Location from '../models/Location.js';

const waitFor = (client, event, timeoutMs = 4000) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => {
    client.off(event, handler);
    reject(new Error(`Timed out waiting for "${event}"`));
  }, timeoutMs);
  const handler = (payload) => { clearTimeout(timer); resolve(payload); };
  client.once(event, handler);
});

const assert = (condition, message) => {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
};

const run = async () => {
  const origTimeout = environment.dispatchOfferTimeoutMs;
  environment.dispatchOfferTimeoutMs = 900; // fast timeout for verification

  const dbName = `myambulance_dispatch_verify_${Date.now()}`;
  const baseUri = environment.mongoUri;
  const parsed = new URL(baseUri);
  parsed.pathname = `/${dbName}`;
  const tempUri = parsed.toString();

  await mongoose.connect(tempUri);
  const server = http.createServer(app);
  const io = initializeSocket(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const apiUrl = `http://127.0.0.1:${port}/api`;
  const socketUrl = `http://127.0.0.1:${port}`;
  const clients = [];

  const tokenFor = (userId) => jwt.sign({ sub: userId.toString() }, environment.jwtSecret, { expiresIn: '10m' });
  const apiFetch = async (path, { method = 'GET', token, body, headers = {} } = {}) => {
    const res = await fetch(`${apiUrl}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });
    return { status: res.status, json: await res.json() };
  };
  const connectClient = (token) => new Promise((resolve, reject) => {
    const c = clientIo(socketUrl, { auth: { token }, transports: ['websocket'], reconnection: false });
    c.once('connect', () => { clients.push(c); resolve(c); });
    c.once('connect_error', reject);
  });

  try {
    const randPass = () => crypto.randomBytes(18).toString('base64url');

    // Create isolated test accounts & resources in temp DB ONLY.
    const patient = await User.create({ name: 'Test Patient', email: 'p@test.local', password: randPass(), role: USER_ROLES.PATIENT, isActive: true, isVerified: true });
    const hospitalOwner = await User.create({ name: 'Hospital Owner', email: 'h@test.local', password: randPass(), role: USER_ROLES.HOSPITAL, isActive: true, isVerified: true });
    const driverUser1 = await User.create({ name: 'Driver One', email: 'd1@test.local', password: randPass(), role: USER_ROLES.DRIVER, isActive: true, isVerified: true });
    const driverUser2 = await User.create({ name: 'Driver Two', email: 'd2@test.local', password: randPass(), role: USER_ROLES.DRIVER, isActive: true, isVerified: true });
    const adminUser = await User.create({ name: 'Test Admin', email: 'a@test.local', password: randPass(), role: USER_ROLES.ADMIN, isActive: true, isVerified: true });

    const hospital = await Hospital.create({
      name: 'Verify Pune Hospital', ownerUser: hospitalOwner._id, address: '1 MG Road',
      city: 'Pune', state: 'Maharashtra', postalCode: '411001', contactPhone: '+91 20 1111 2222',
      latitude: 18.53, longitude: 73.87, approvalStatus: 'APPROVED', isActive: true, approvedAt: new Date()
    });

    const driver1 = await Driver.create({ user: driverUser1._id, displayName: 'Driver One', licenceVerificationStatus: 'VERIFIED', employmentStatus: 'ACTIVE', experienceYears: 5 });
    const driver2 = await Driver.create({ user: driverUser2._id, displayName: 'Driver Two', licenceVerificationStatus: 'VERIFIED', employmentStatus: 'ACTIVE', experienceYears: 7 });

    const amb1 = await Ambulance.create({ registrationNumber: 'MH12TST001', hospital: hospital._id, assignedDriver: driver1._id, category: 'BLS', facilities: ['OXYGEN'], operationalStatus: 'READY', availabilityStatus: 'AVAILABLE', isActive: true });
    const amb2 = await Ambulance.create({ registrationNumber: 'MH12TST002', hospital: hospital._id, assignedDriver: driver2._id, category: 'BLS', facilities: ['OXYGEN'], operationalStatus: 'READY', availabilityStatus: 'AVAILABLE', isActive: true });

    driver1.assignedAmbulance = amb1._id; await driver1.save();
    driver2.assignedAmbulance = amb2._id; await driver2.save();

    await Location.create({ ambulance: amb1._id, driver: driver1._id, location: { type: 'Point', coordinates: [73.856, 18.521] }, recordedAt: new Date() });
    await Location.create({ ambulance: amb2._id, driver: driver2._id, location: { type: 'Point', coordinates: [73.860, 18.525] }, recordedAt: new Date() });

    const pToken = tokenFor(patient._id);
    const d1Token = tokenFor(driverUser1._id);
    const d2Token = tokenFor(driverUser2._id);
    const aToken = tokenFor(adminUser._id);

    const pSocket = await connectClient(pToken);
    const d1Socket = await connectClient(d1Token);
    const d2Socket = await connectClient(d2Token);
    const aSocket = await connectClient(aToken);

    let d2UnexpectedOffers = 0;
    const onD2InitialOffer = () => { d2UnexpectedOffers += 1; };
    d2Socket.on('dispatch:offer', onD2InitialOffer);

    // 1. User submits booking request.
    const d1OfferPromise = waitFor(d1Socket, 'dispatch:offer');
    const createRes = await apiFetch('/bookings', {
      method: 'POST',
      token: pToken,
      headers: { 'Idempotency-Key': 'verify-dispatch-1' },
      body: {
        ambulanceId: amb1._id.toString(),
        destinationHospitalId: hospital._id.toString(),
        pickup: { description: 'FC Road Main Gate', latitude: 18.5204, longitude: 73.8567 },
        requestedCategory: 'BLS',
        requiredFacilities: ['OXYGEN']
      }
    });
    assert(createRes.status === 201, `Expected 201 creating booking, got ${createRes.status}: ${JSON.stringify(createRes.json)}`);
    const bookingId = createRes.json.data.booking.id;

    // 2. Verify persistence in MongoDB.
    const saved = await Booking.findById(bookingId);
    assert(saved && saved.status === 'PENDING' && saved.dispatch?.state === 'OFFERING', 'Booking must be persisted as PENDING/OFFERING');

    // 3. Verify ONLY Driver 1 received the offer.
    const d1Offer = await d1OfferPromise;
    assert(d1Offer.bookingId === bookingId && d1Offer.attempt === 1, 'Driver 1 must receive attempt #1 offer');
    await new Promise((r) => setTimeout(r, 150));
    assert(d2UnexpectedOffers === 0, 'Unrelated Driver 2 must NOT receive Driver 1 offer');
    d2Socket.off('dispatch:offer', onD2InitialOffer);

    // 4. Driver 1 REJECTS -> Driver 2 must receive attempt #2 offer!
    const d1ClosedPromise = waitFor(d1Socket, 'dispatch:offer:closed');
    const d2OfferPromise = waitFor(d2Socket, 'dispatch:offer');
    const pRedispatchPromise = waitFor(pSocket, 'dispatch:redispatched');
    const rejectRes = await apiFetch(`/bookings/${bookingId}/reject`, {
      method: 'PATCH', token: d1Token, body: { reason: 'Busy on another call' }
    });
    assert(rejectRes.status === 200, `Expected 200 on reject, got ${rejectRes.status}: ${JSON.stringify(rejectRes.json)}`);
    const [d1Closed, d2Offer, pRedispatch] = await Promise.all([d1ClosedPromise, d2OfferPromise, pRedispatchPromise]);
    assert(d1Closed.reason === 'REJECTED', 'Driver 1 offer should close as REJECTED');
    assert(d2Offer.bookingId === bookingId && d2Offer.attempt === 2, 'Driver 2 should receive attempt #2 offer');
    assert(pRedispatch.bookingId === bookingId, 'User should receive dispatch:redispatched');

    // 5. Verify Driver 1 CANNOT accept after reassignment, and Driver 2 CAN accept atomically!
    const pAcceptedPromise = waitFor(pSocket, 'booking:accepted');
    const aAcceptedPromise = waitFor(aSocket, 'booking:accepted');
    const [d1LateAccept, d2Accept, d2DupAccept] = await Promise.all([
      apiFetch(`/bookings/${bookingId}/accept`, { method: 'PATCH', token: d1Token }),
      apiFetch(`/bookings/${bookingId}/accept`, { method: 'PATCH', token: d2Token }),
      apiFetch(`/bookings/${bookingId}/accept`, { method: 'PATCH', token: d2Token })
    ]);
    assert(d1LateAccept.status === 404 || d1LateAccept.status === 409, `Driver 1 late accept must fail, got ${d1LateAccept.status}`);
    assert([d2Accept.status, d2DupAccept.status].filter((s) => s === 200).length === 1, 'Exactly one concurrent Driver 2 accept may succeed');
    assert([d2Accept.status, d2DupAccept.status].filter((s) => s === 409).length === 1, 'Duplicate concurrent accept must return 409');

    const [pAccepted, aAccepted] = await Promise.all([pAcceptedPromise, aAcceptedPromise]);
    assert(pAccepted.status === 'ACCEPTED' && pAccepted.driverDetails?.displayName === 'Driver Two', 'User must receive Driver Two acceptance details');
    assert(aAccepted.status === 'ACCEPTED', 'Admin must receive acceptance event');

    // 6. User joins booking room and receives live GPS update from Driver 2.
    await new Promise((resolve) => pSocket.emit('booking:join', bookingId, resolve));
    const liveLocPromise = waitFor(pSocket, 'tracking:location');
    const locAck = await new Promise((resolve) => d2Socket.emit('driver:location:update', {
      bookingId, ambulanceId: amb2._id.toString(), latitude: 18.522, longitude: 73.858, accuracy: 12, heading: 120, speed: 9.5
    }, resolve));
    assert(locAck.ok === true, `Driver 2 location emit must succeed: ${JSON.stringify(locAck)}`);
    const liveLoc = await liveLocPromise;
    assert(liveLoc.latitude === 18.522 && liveLoc.longitude === 73.858, 'User must receive live GPS update');

    // Complete booking 1 so both ambulances become AVAILABLE again.
    await apiFetch(`/bookings/${bookingId}/status`, { method: 'PATCH', token: d2Token, body: { status: 'ARRIVED' } });
    await apiFetch(`/bookings/${bookingId}/status`, { method: 'PATCH', token: d2Token, body: { status: 'IN_PROGRESS' } });
    const completeRes = await apiFetch(`/bookings/${bookingId}/status`, { method: 'PATCH', token: d2Token, body: { status: 'COMPLETED' } });
    assert(completeRes.status === 200, 'Booking 1 must complete cleanly');

    // 7. TIMEOUT + NO_DRIVER_AVAILABLE scenario!
    const createRes2 = await apiFetch('/bookings', {
      method: 'POST',
      token: pToken,
      headers: { 'Idempotency-Key': 'verify-dispatch-2' },
      body: {
        ambulanceId: amb1._id.toString(),
        destinationHospitalId: hospital._id.toString(),
        pickup: { description: 'Deccan Gymkhana', latitude: 18.516, longitude: 73.841 },
        requestedCategory: 'BLS',
        requiredFacilities: ['OXYGEN']
      }
    });
    assert(createRes2.status === 201, 'Booking 2 must be created');
    const b2Id = createRes2.json.data.booking.id;

    // Wait for Driver 1 offer to timeout -> Driver 2 must get attempt #2!
    const d2TimeoutOfferPromise = waitFor(d2Socket, 'dispatch:offer', 4000);
    const d1TimeoutClosedPromise = waitFor(d1Socket, 'dispatch:offer:closed', 4000);
    const [d1TimedOut, d2OfferAfterTimeout] = await Promise.all([d1TimeoutClosedPromise, d2TimeoutOfferPromise]);
    assert(d1TimedOut.reason === 'TIMED_OUT', `Driver 1 offer should close as TIMED_OUT, got ${d1TimedOut.reason}`);
    assert(d2OfferAfterTimeout.bookingId === b2Id && d2OfferAfterTimeout.attempt === 2, 'Driver 2 must receive attempt #2 after timeout');

    // Verify reconnect recovery: Driver 2 fetches persisted pending offer via REST.
    const d2List = await apiFetch('/bookings', { token: d2Token });
    assert(d2List.json.data.items.some((item) => item.id === b2Id && item.status === 'PENDING'), 'Driver 2 REST fetch must recover pending offer');

    // Driver 2 rejects -> no eligible driver left -> REJECTED + dispatch:no_driver!
    const noDriverPromise = waitFor(pSocket, 'dispatch:no_driver', 4000);
    const b2RejectRes = await apiFetch(`/bookings/${b2Id}/reject`, {
      method: 'PATCH', token: d2Token, body: { reason: 'End of shift' }
    });
    assert(b2RejectRes.status === 200 && b2RejectRes.json.data.booking.status === 'REJECTED', 'Booking 2 must end as REJECTED');
    const noDriverEvent = await noDriverPromise;
    assert(noDriverEvent.bookingId === b2Id, 'User must receive dispatch:no_driver event');

    const finalB2 = await Booking.findById(b2Id);
    assert(finalB2.dispatch.state === 'NO_DRIVER_AVAILABLE', 'Final dispatch state must be NO_DRIVER_AVAILABLE');
    assert(finalB2.dispatch.history.map((h) => h.action).join(',') === 'OFFERED,TIMED_OUT,OFFERED,REJECTED,NO_DRIVER_AVAILABLE',
      `Unexpected dispatch history: ${finalB2.dispatch.history.map((h) => h.action).join(',')}`);

    console.log('ALL_LIVE_DISPATCH_SCENARIOS_PASSED:', JSON.stringify({
      booking1: bookingId,
      booking2: b2Id,
      booking2History: finalB2.dispatch.history.map((h) => h.action)
    }));
  } finally {
    environment.dispatchOfferTimeoutMs = origTimeout;
    clearAllOfferTimers();
    for (const c of clients) c.close();
    await new Promise((resolve) => io.close(() => server.close(resolve)));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  }
};

run().catch((error) => {
  console.error('LIVE_DISPATCH_VERIFICATION_FAILED:', error);
  process.exitCode = 1;
});
