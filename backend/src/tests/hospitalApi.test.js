import mongoose from 'mongoose';
import { jest } from '@jest/globals';
import Hospital from '../models/Hospital.js';
import Ambulance from '../models/Ambulance.js';
import User, { USER_ROLES } from '../models/User.js';
import Booking from '../models/Booking.js';
import hospitalService from '../services/hospitalService.js';
import { HOSPITAL_APPROVAL_STATUS } from '../utils/constants.js';

const ownerId = new mongoose.Types.ObjectId();
const otherOwnerId = new mongoose.Types.ObjectId();
const hospitalId = new mongoose.Types.ObjectId();
const hospitalInput = {
  name: 'City Hospital', address: '10 Main Road', city: 'Pune', state: 'Maharashtra',
  postalCode: '411001', contactPhone: '+912012345678', latitude: 18.52, longitude: 73.85,
  services: ['Emergency']
};
const hospitalDocument = (overrides = {}) => new Hospital({
  _id: hospitalId,
  ownerUser: ownerId,
  ...hospitalInput,
  ...overrides
});

describe('Hospital management service', () => {
  afterEach(() => jest.restoreAllMocks());

  test('HOSPITAL User registers under their authenticated User and remains pending', async () => {
    jest.spyOn(User, 'exists').mockResolvedValue({ _id: ownerId });
    jest.spyOn(Hospital, 'exists').mockResolvedValue(null);
    jest.spyOn(Hospital.prototype, 'save').mockImplementation(async function save() { return this; });
    const user = { _id: ownerId, role: USER_ROLES.HOSPITAL };

    const result = await hospitalService.registerHospital(user, hospitalInput);

    expect(result).toMatchObject({ name: 'City Hospital', approvalStatus: HOSPITAL_APPROVAL_STATUS.PENDING, isActive: true });
    expect(result).not.toHaveProperty('ownerUser');
    expect(User.exists).toHaveBeenCalledWith({ _id: ownerId, role: USER_ROLES.HOSPITAL });
  });

  test('HOSPITAL User cannot choose an owner and ADMIN must supply a valid HOSPITAL owner', async () => {
    const hospitalUser = { _id: ownerId, role: USER_ROLES.HOSPITAL };
    await expect(hospitalService.registerHospital(hospitalUser, { ...hospitalInput, ownerUser: otherOwnerId }))
      .rejects.toMatchObject({ statusCode: 403 });

    await expect(hospitalService.registerHospital({ role: USER_ROLES.ADMIN }, hospitalInput))
      .rejects.toMatchObject({ statusCode: 400 });

    jest.spyOn(User, 'exists').mockResolvedValue(null);
    await expect(hospitalService.registerHospital({ role: USER_ROLES.ADMIN }, { ...hospitalInput, ownerUser: otherOwnerId }))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  test('an owner cannot register a second Hospital', async () => {
    jest.spyOn(User, 'exists').mockResolvedValue({ _id: ownerId });
    jest.spyOn(Hospital, 'exists').mockResolvedValue({ _id: hospitalId });
    const save = jest.spyOn(Hospital.prototype, 'save');

    await expect(hospitalService.registerHospital(
      { _id: ownerId, role: USER_ROLES.HOSPITAL }, hospitalInput
    )).rejects.toMatchObject({ statusCode: 409 });
    expect(save).not.toHaveBeenCalled();
  });

  test('public listing forces active and approved visibility and returns no owner account fields', async () => {
    const doc = hospitalDocument({ approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED });
    const query = {
      select: jest.fn().mockReturnThis(),
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([doc])
    };
    const find = jest.spyOn(Hospital, 'find').mockReturnValue(query);
    jest.spyOn(Hospital, 'countDocuments').mockResolvedValue(1);

    const result = await hospitalService.listHospitals(null, { name: 'City', page: 1, limit: 10 });

    expect(find.mock.calls[0][0]).toMatchObject({ approvalStatus: 'APPROVED', isActive: true });
    expect(result.items[0]).toMatchObject({ name: 'City Hospital', contactPhone: '+912012345678' });
    expect(result.items[0]).not.toHaveProperty('ownerUser');
    expect(result.items[0]).not.toHaveProperty('approvalStatus');
  });

  test('public users cannot request private approval or active filters', async () => {
    await expect(hospitalService.listHospitals(null, { approvalStatus: 'PENDING' }))
      .rejects.toMatchObject({ statusCode: 403 });
  });

  test('public coordinate search sorts by calculated distance and paginates in MongoDB', async () => {
    const aggregate = jest.spyOn(Hospital, 'aggregate').mockResolvedValue([{
      items: [{ ...hospitalDocument({ approvalStatus: 'APPROVED' }).toObject(), distanceKm: 2.6 }], count: [{ total: 1 }]
    }]);
    const result = await hospitalService.listHospitals(null, { latitude: 18.5, longitude: 73.8, page: 2, limit: 5 });
    const pipeline = aggregate.mock.calls[0][0];
    expect(pipeline[0].$match).toMatchObject({ approvalStatus: 'APPROVED', isActive: true });
    expect(pipeline.some((stage) => stage.$sort?.distanceKm === 1)).toBe(true);
    expect(pipeline.at(-1).$facet.items).toEqual([{ $skip: 5 }, { $limit: 5 }]);
    expect(result.items[0]).toMatchObject({ distanceKm: 2.6 });
    expect(result.items[0]).not.toHaveProperty('ownerUser');
  });

  test('public detail hides inactive or unapproved Hospitals while owners retain access', async () => {
    const doc = hospitalDocument({ approvalStatus: HOSPITAL_APPROVAL_STATUS.PENDING });
    jest.spyOn(Hospital, 'findById').mockReturnValue({ select: jest.fn().mockResolvedValue(doc) });

    await expect(hospitalService.getHospital(hospitalId, null)).rejects.toMatchObject({ statusCode: 404 });
    const ownerResult = await hospitalService.getHospital(hospitalId, { _id: ownerId, role: USER_ROLES.HOSPITAL });
    expect(ownerResult).toMatchObject({ name: 'City Hospital', approvalStatus: 'PENDING' });
    expect(ownerResult).not.toHaveProperty('ownerUser');
  });

  test('Hospital owner may edit approved fields but cannot change active or approval status', async () => {
    const doc = hospitalDocument({ approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED });
    doc.save = jest.fn().mockResolvedValue(doc);
    jest.spyOn(Hospital, 'findById').mockReturnValue({ select: jest.fn().mockResolvedValue(doc) });

    const updated = await hospitalService.updateHospital(hospitalId, { _id: ownerId, role: USER_ROLES.HOSPITAL }, { city: 'Mumbai' });
    expect(updated.city).toBe('Mumbai');
    expect(doc.save).toHaveBeenCalled();
    await expect(hospitalService.updateHospital(hospitalId, { _id: ownerId, role: USER_ROLES.HOSPITAL }, { isActive: false }))
      .rejects.toMatchObject({ statusCode: 403 });
    await expect(hospitalService.updateHospital(hospitalId, { _id: ownerId, role: USER_ROLES.HOSPITAL }, { approvalStatus: 'SUSPENDED' }))
      .rejects.toMatchObject({ statusCode: 400 });
  });

  test('ADMIN approval follows the transition table and records approval time', async () => {
    const doc = hospitalDocument({ approvalStatus: HOSPITAL_APPROVAL_STATUS.PENDING });
    doc.save = jest.fn().mockResolvedValue(doc);
    jest.spyOn(Hospital, 'findById').mockReturnValue({ select: jest.fn().mockResolvedValue(doc) });
    jest.spyOn(Booking, 'exists').mockResolvedValue(null);
    jest.spyOn(Ambulance, 'updateMany').mockResolvedValue({ modifiedCount: 0 });
    jest.spyOn(User, 'updateOne').mockResolvedValue({ modifiedCount: 1 });

    const result = await hospitalService.updateHospitalApproval(hospitalId, HOSPITAL_APPROVAL_STATUS.APPROVED);
    expect(result.approvalStatus).toBe('APPROVED');
    expect(result.approvedAt).toBeInstanceOf(Date);

    doc.approvalStatus = HOSPITAL_APPROVAL_STATUS.PENDING;
    doc.save.mockClear();
    await expect(hospitalService.updateHospitalApproval(hospitalId, HOSPITAL_APPROVAL_STATUS.SUSPENDED))
      .rejects.toMatchObject({ statusCode: 409 });
    expect(doc.save).not.toHaveBeenCalled();
  });

  test('approval withdrawal is blocked by active bookings and disables fleet when permitted', async () => {
    const doc = hospitalDocument({ approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED });
    doc.save = jest.fn().mockResolvedValue(doc);
    jest.spyOn(Hospital, 'findById').mockReturnValue({ select: jest.fn().mockResolvedValue(doc) });
    jest.spyOn(Booking, 'exists').mockResolvedValue({ _id: new mongoose.Types.ObjectId() });
    const updateFleet = jest.spyOn(Ambulance, 'updateMany').mockResolvedValue({ modifiedCount: 0 });

    await expect(hospitalService.updateHospitalApproval(hospitalId, HOSPITAL_APPROVAL_STATUS.SUSPENDED))
      .rejects.toMatchObject({ statusCode: 409 });
    expect(updateFleet).not.toHaveBeenCalled();
    expect(doc.save).not.toHaveBeenCalled();
  });
});
