import mongoose from 'mongoose';
import { jest } from '@jest/globals';
import Ambulance from '../models/Ambulance.js';
import Booking from '../models/Booking.js';
import Driver from '../models/Driver.js';
import Hospital from '../models/Hospital.js';
import User, { USER_ROLES } from '../models/User.js';
import ambulanceService from '../services/ambulanceService.js';
import { AMBULANCE_AVAILABILITY_STATUS, AMBULANCE_OPERATIONAL_STATUS, HOSPITAL_APPROVAL_STATUS } from '../utils/constants.js';

const hospitalId = new mongoose.Types.ObjectId();
const otherHospitalId = new mongoose.Types.ObjectId();
const ownerId = new mongoose.Types.ObjectId();
const driverId = new mongoose.Types.ObjectId();
const driverUserId = new mongoose.Types.ObjectId();
const ambulanceId = new mongoose.Types.ObjectId();

const activeHospital = (overrides = {}) => new Hospital({
  _id: hospitalId,
  ownerUser: ownerId,
  name: 'City Hospital', address: '1 Main Road', city: 'Pune', state: 'Maharashtra',
  postalCode: '411001', contactPhone: '+912012345678', latitude: 18.5, longitude: 73.8,
  approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED,
  ...overrides
});

const readyAmbulance = (overrides = {}) => new Ambulance({
  _id: ambulanceId,
  registrationNumber: 'MH-12-AB-1234',
  hospital: hospitalId,
  assignedDriver: driverId,
  category: 'BLS',
  facilities: ['OXYGEN'],
  operationalStatus: AMBULANCE_OPERATIONAL_STATUS.READY,
  availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE,
  isActive: true,
  ...overrides
});

const resolvedQuery = (value) => ({
  select: jest.fn().mockReturnThis(),
  session: jest.fn().mockResolvedValue(value),
  then(resolve, reject) { return Promise.resolve(value).then(resolve, reject); }
});

const mockTransaction = () => {
  const session = {
    withTransaction: jest.fn(async (work) => work(session)),
    endSession: jest.fn().mockResolvedValue(undefined)
  };

  jest.spyOn(mongoose, 'startSession').mockResolvedValue(session);
  return session;
};

const sessionQuery = (value) => ({
  session: jest.fn().mockResolvedValue(value)
});
describe('Ambulance management service', () => {
  afterEach(() => jest.restoreAllMocks());

  test('HOSPITAL User cannot register an Ambulance under another Hospital', async () => {
    const hospital = activeHospital({ ownerUser: otherHospitalId });
    jest.spyOn(Hospital, 'findById').mockReturnValue({ select: jest.fn().mockResolvedValue(hospital) });
    const create = jest.spyOn(Ambulance, 'create');

    await expect(ambulanceService.registerAmbulance(
      { _id: ownerId, role: USER_ROLES.HOSPITAL },
      { hospitalId, registrationNumber: 'A-100', category: 'BLS' }
    )).rejects.toMatchObject({ statusCode: 403 });
    expect(create).not.toHaveBeenCalled();
  });

  test('new inventory defaults to inactive, out of service, and unavailable', async () => {
    jest.spyOn(Hospital, 'findById').mockReturnValue({ select: jest.fn().mockResolvedValue(activeHospital()) });
    jest.spyOn(Ambulance, 'create').mockImplementation(async (fields) => new Ambulance(fields));

    const result = await ambulanceService.registerAmbulance(
      { role: USER_ROLES.ADMIN },
      { hospitalId, registrationNumber: 'mh-12-ab-1234', category: 'BLS', facilities: ['OXYGEN'] }
    );

    expect(result).toMatchObject({
      registrationNumber: 'MH-12-AB-1234',
      isActive: false,
      operationalStatus: 'OUT_OF_SERVICE',
      availabilityStatus: 'UNAVAILABLE'
    });
  });

  test('Hospital owner can register an Ambulance under its own Hospital', async () => {
    jest.spyOn(Hospital, 'findById').mockReturnValue({ select: jest.fn().mockResolvedValue(activeHospital()) });
    jest.spyOn(Ambulance, 'create').mockImplementation(async (fields) => new Ambulance(fields));

    const result = await ambulanceService.registerAmbulance(
      { _id: ownerId, role: USER_ROLES.HOSPITAL },
      { hospitalId, registrationNumber: 'A-150', category: 'ALS', facilities: ['OXYGEN', 'VENTILATOR'] }
    );

    expect(result).toMatchObject({ hospitalId: hospitalId.toString(), category: 'ALS', isActive: false });
  });

  test('public list forces approved and bookable inventory and exposes a safe projection', async () => {
    const doc = {
      _id: ambulanceId,
      category: 'BLS',
      facilities: ['OXYGEN'],
      description: undefined,
      hospital: activeHospital(),
      registrationNumber: 'PRIVATE-REGISTRATION',
      assignedDriver: driverId
    };
    const query = {
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      populate: jest.fn().mockResolvedValue([doc])
    };
    const find = jest.spyOn(Ambulance, 'find').mockReturnValue(query);
    jest.spyOn(Ambulance, 'countDocuments').mockResolvedValue(1);
    jest.spyOn(Hospital, 'distinct').mockResolvedValue([hospitalId]);
    jest.spyOn(Driver, 'aggregate').mockResolvedValue([
  {
    _id: driverId,
    assignedAmbulance: ambulanceId
  }
]);

    const result = await ambulanceService.listAmbulances(null, { category: 'BLS', facility: 'OXYGEN' });

    expect(find.mock.calls[0][0]).toMatchObject({
  category: 'BLS',
  facilities: { $all: ['OXYGEN'] },
  isActive: true,
  operationalStatus: 'READY',
  availabilityStatus: 'AVAILABLE',
  hospital: { $in: [hospitalId] },
  $or: [
    {
      _id: ambulanceId,
      assignedDriver: driverId
    }
  ]
});
    expect(result.items[0]).toMatchObject({ category: 'BLS', hospital: { name: 'City Hospital' } });
    expect(result.items[0]).not.toHaveProperty('registrationNumber');
    expect(result.items[0]).not.toHaveProperty('assignedDriverId');
    expect(result.items[0].hospital).not.toHaveProperty('ownerUser');
  });

  test('public list cannot request private active or operational filters', async () => {
    await expect(ambulanceService.listAmbulances(null, { isActive: false })).rejects.toMatchObject({ statusCode: 403 });
  });

  test('nearby search uses fresh latest locations, bookable inventory, filters, distance order and safe projection', async () => {
    const aggregate = jest.spyOn(Ambulance, 'aggregate').mockResolvedValue([{
      items: [{
        _id: ambulanceId, category: 'ALS', facilities: ['OXYGEN'], distanceKm: 3.24,
        latestLocation: { location: { coordinates: [73.85, 18.52] }, recordedAt: new Date() },
        hospital: { _id: hospitalId, name: 'City Hospital', city: 'Pune', ownerUser: ownerId }
      }], count: [{ total: 1 }]
    }]);

    const result = await ambulanceService.searchNearbyAmbulances({
      latitude: 18.52, longitude: 73.85, radiusKm: 10, category: 'ALS', facility: ['OXYGEN'], page: 1, limit: 5
    });
    const pipeline = aggregate.mock.calls[0][0];
    expect(pipeline[0].$match).toMatchObject({ isActive: true, operationalStatus: 'READY', availabilityStatus: 'AVAILABLE', category: 'ALS', facilities: { $all: ['OXYGEN'] } });
    expect(pipeline.some((stage) => stage.$lookup?.from === 'locations')).toBe(true);
    expect(pipeline.at(-2)).toHaveProperty('$sort.distanceKm', 1);
    expect(result.items[0]).toMatchObject({ category: 'ALS', distanceKm: 3.2, hospital: { name: 'City Hospital' } });
    expect(result.items[0]).not.toHaveProperty('registrationNumber');
    expect(result.items[0].hospital).not.toHaveProperty('ownerUser');
    expect(result.locationFreshnessSeconds).toBe(300);
  });

  test('Hospital owner cannot update an Ambulance belonging to another Hospital', async () => {
    const ambulance = readyAmbulance();
    const hospital = activeHospital({ ownerUser: otherHospitalId });
    jest.spyOn(Ambulance, 'findById').mockResolvedValue(ambulance);
    jest.spyOn(Hospital, 'findById').mockReturnValue({ select: jest.fn().mockResolvedValue(hospital) });
    jest.spyOn(Booking, 'exists').mockResolvedValue(null);
    const save = jest.spyOn(ambulance, 'save');

    await expect(ambulanceService.updateAmbulance(
      ambulanceId,
      { _id: ownerId, role: USER_ROLES.HOSPITAL },
      { description: 'Unauthorized edit' }
    )).rejects.toMatchObject({ statusCode: 403 });
    expect(save).not.toHaveBeenCalled();
  });

   test('operational status cannot change while an active Booking reserves the Ambulance', async () => {
    mockTransaction();
    const ambulance = readyAmbulance();

    jest.spyOn(Ambulance, 'findById').mockReturnValue(sessionQuery(ambulance));
    jest.spyOn(Booking, 'exists').mockReturnValue(
      sessionQuery({ _id: new mongoose.Types.ObjectId() })
    );

    const save = jest.spyOn(ambulance, 'save');

    await expect(ambulanceService.updateOperationalStatus(
      ambulanceId,
      { role: USER_ROLES.ADMIN },
      AMBULANCE_OPERATIONAL_STATUS.MAINTENANCE
    )).rejects.toMatchObject({ statusCode: 409 });

    expect(save).not.toHaveBeenCalled();
  });

  test('valid operational transition returns the Ambulance to READY but keeps it unavailable', async () => {
    const session = mockTransaction();
    const ambulance = readyAmbulance({
      operationalStatus: AMBULANCE_OPERATIONAL_STATUS.MAINTENANCE,
      availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE
    });

    jest.spyOn(Ambulance, 'findById').mockReturnValue(sessionQuery(ambulance));
    jest.spyOn(Booking, 'exists').mockReturnValue(sessionQuery(null));
    jest.spyOn(ambulance, 'save').mockResolvedValue(ambulance);

    await ambulanceService.updateOperationalStatus(
      ambulanceId,
      { role: USER_ROLES.ADMIN },
      AMBULANCE_OPERATIONAL_STATUS.READY
    );

    expect(ambulance.operationalStatus).toBe(AMBULANCE_OPERATIONAL_STATUS.READY);
    expect(ambulance.availabilityStatus).toBe(AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE);
    expect(ambulance.save).toHaveBeenCalledWith({ session });
  });

  test('deactivation is soft and refuses active reservations', async () => {
    const session = mockTransaction();
    const ambulance = readyAmbulance();

    jest.spyOn(Ambulance, 'findById').mockReturnValue(sessionQuery(ambulance));
    jest.spyOn(Booking, 'exists').mockReturnValue(sessionQuery(null));
    jest.spyOn(ambulance, 'save').mockResolvedValue(ambulance);

    const result = await ambulanceService.deactivateAmbulance(
      ambulanceId,
      { role: USER_ROLES.ADMIN }
    );

    expect(ambulance.isActive).toBe(false);
    expect(ambulance.availabilityStatus).toBe(AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE);
    expect(ambulance.save).toHaveBeenCalledWith({ session });
    expect(result).not.toHaveProperty('password');
  });

  test('manual availability cannot create RESERVED state or override a reservation', async () => {
    const ambulance = readyAmbulance();

    await expect(ambulanceService.updateAvailability(
      ambulanceId,
      { role: USER_ROLES.ADMIN },
      AMBULANCE_AVAILABILITY_STATUS.RESERVED
    )).rejects.toMatchObject({ statusCode: 409 });

    mockTransaction();

    jest.spyOn(Ambulance, 'findById').mockReturnValue(sessionQuery(ambulance));
    jest.spyOn(Booking, 'exists').mockReturnValue(
      sessionQuery({ _id: new mongoose.Types.ObjectId() })
    );

    await expect(ambulanceService.updateAvailability(
      ambulanceId,
      { role: USER_ROLES.ADMIN },
      AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE
    )).rejects.toMatchObject({ statusCode: 409 });
  });

  test('assigned Driver can change availability only for their own Ambulance', async () => {
    const session = mockTransaction();
    const ambulance = readyAmbulance();

    jest.spyOn(Ambulance, 'findById').mockReturnValue(sessionQuery(ambulance));
    jest.spyOn(Driver, 'findOne').mockReturnValue(sessionQuery({ _id: driverId }));
    jest.spyOn(Booking, 'exists').mockReturnValue(sessionQuery(null));
    jest.spyOn(ambulance, 'save').mockResolvedValue(ambulance);

    const result = await ambulanceService.updateAvailability(
      ambulanceId,
      { _id: driverUserId, role: USER_ROLES.DRIVER },
      AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE
    );

    expect(result).not.toHaveProperty('registrationNumber');
    expect(ambulance.availabilityStatus).toBe(AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE);
    expect(ambulance.save).toHaveBeenCalledWith({ session });
  });
  test('assignment writes require transaction support and verify Driver eligibility', async () => {
    const hospital = activeHospital();
    const driver = new Driver({
      _id: driverId,
      user: driverUserId,
      displayName: 'Verified Driver',
      employmentStatus: 'ACTIVE',
      licenceVerificationStatus: 'VERIFIED'
    });
    const session = { withTransaction: jest.fn(async (work) => work(session)), endSession: jest.fn() };
    jest.spyOn(mongoose, 'startSession').mockResolvedValue(session);
    jest.spyOn(Hospital, 'findById').mockReturnValue({ select: jest.fn().mockResolvedValue(hospital) });
    jest.spyOn(Driver, 'findById').mockReturnValue(resolvedQuery(driver));
    jest.spyOn(User, 'findById').mockReturnValue(resolvedQuery({ isActive: true, isVerified: true }));
    const updateDriver = jest.spyOn(Driver, 'findOneAndUpdate').mockResolvedValue(driver);
    jest.spyOn(Ambulance.prototype, 'save').mockImplementation(async function save() { return this; });

    const result = await ambulanceService.registerAmbulance(
      { role: USER_ROLES.ADMIN },
      { hospitalId, registrationNumber: 'A-200', category: 'BLS', assignedDriver: driverId }
    );

    expect(session.withTransaction).toHaveBeenCalled();
    expect(updateDriver).toHaveBeenCalledWith(
      expect.objectContaining({ _id: driverId, employmentStatus: 'ACTIVE', licenceVerificationStatus: 'VERIFIED' }),
      { $set: { assignedAmbulance: expect.any(mongoose.Types.ObjectId) } },
      expect.objectContaining({ session, runValidators: true })
    );
    expect(result.assignedDriverId).toBe(driverId.toString());
    expect(session.endSession).toHaveBeenCalled();
  });

  test('unavailable MongoDB transactions fail explicitly for assignment writes', async () => {
    const session = {
      withTransaction: jest.fn().mockRejectedValue({
        code: 20,
        message: 'Transaction numbers are only allowed on a replica set member or mongos'
      }),
      endSession: jest.fn()
    };
    jest.spyOn(mongoose, 'startSession').mockResolvedValue(session);
    jest.spyOn(Hospital, 'findById').mockReturnValue({ select: jest.fn().mockResolvedValue(activeHospital()) });

    await expect(ambulanceService.registerAmbulance(
      { role: USER_ROLES.ADMIN },
      { hospitalId, registrationNumber: 'A-201', category: 'BLS', assignedDriver: driverId }
    )).rejects.toMatchObject({ statusCode: 503, message: expect.stringContaining('replica set') });
    expect(session.endSession).toHaveBeenCalled();
  });

  test('inactive or unverified Drivers cannot be assigned', async () => {
    const session = { withTransaction: jest.fn(async (work) => work(session)), endSession: jest.fn() };
    const ineligible = new Driver({
      _id: driverId,
      user: driverUserId,
      displayName: 'Unverified Driver',
      employmentStatus: 'INACTIVE',
      licenceVerificationStatus: 'PENDING'
    });
    jest.spyOn(mongoose, 'startSession').mockResolvedValue(session);
    jest.spyOn(Hospital, 'findById').mockReturnValue({ select: jest.fn().mockResolvedValue(activeHospital()) });
    jest.spyOn(Driver, 'findById').mockReturnValue(resolvedQuery(ineligible));
    const updateDriver = jest.spyOn(Driver, 'findOneAndUpdate');

    await expect(ambulanceService.registerAmbulance(
      { role: USER_ROLES.ADMIN },
      { hospitalId, registrationNumber: 'A-202', category: 'BLS', assignedDriver: driverId }
    )).rejects.toMatchObject({ statusCode: 409 });
    expect(updateDriver).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalled();
  });
});
