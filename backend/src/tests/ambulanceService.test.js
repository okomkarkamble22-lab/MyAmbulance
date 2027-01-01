import mongoose from 'mongoose';
import { jest } from '@jest/globals';
import Ambulance from '../models/Ambulance.js';
import Hospital from '../models/Hospital.js';
import ambulanceService from '../services/ambulanceService.js';

const hospitalId = new mongoose.Types.ObjectId();
const ownerId = new mongoose.Types.ObjectId();
const hospital = { _id: hospitalId, ownerUser: ownerId, approvalStatus: 'APPROVED', isActive: true };

describe('Ambulance service current contract', () => {
  afterEach(() => jest.restoreAllMocks());
  test('registers inactive inventory for an authorized manager', async () => {
    jest.spyOn(Hospital, 'findById').mockReturnValue({ select: jest.fn().mockResolvedValue(hospital) });
    jest.spyOn(Ambulance, 'create').mockImplementation(async (fields) => ({ ...fields, _id: new mongoose.Types.ObjectId() }));
    const result = await ambulanceService.registerAmbulance({ role: 'ADMIN' }, { hospitalId, registrationNumber: 'mh-12-ab-1234', category: 'BLS' });
    expect(result).toMatchObject({ registrationNumber: 'MH-12-AB-1234', isActive: false, operationalStatus: 'OUT_OF_SERVICE', availabilityStatus: 'UNAVAILABLE' });
  });
  test('scopes Hospital registration to its own Hospital', async () => {
    jest.spyOn(Hospital, 'findById').mockReturnValue({ select: jest.fn().mockResolvedValue({ ...hospital, ownerUser: new mongoose.Types.ObjectId() }) });
    await expect(ambulanceService.registerAmbulance({ _id: ownerId, role: 'HOSPITAL' }, { hospitalId, registrationNumber: 'A-2', category: 'BLS' })).rejects.toMatchObject({ statusCode: 403 });
  });
  test('public inventory requires bookable status and hides private fields', async () => {
    const query = { sort: jest.fn().mockReturnThis(), skip: jest.fn().mockReturnThis(), limit: jest.fn().mockReturnThis(), populate: jest.fn().mockResolvedValue([{ _id: new mongoose.Types.ObjectId(), registrationNumber: 'PRIVATE', assignedDriver: new mongoose.Types.ObjectId(), category: 'BLS', hospital: { name: 'City Hospital', ownerUser: ownerId } }]) };
    jest.spyOn(Ambulance, 'find').mockReturnValue(query);
    jest.spyOn(Ambulance, 'countDocuments').mockResolvedValue(1);
    const result = await ambulanceService.listAmbulances(null);
    expect(Ambulance.find).toHaveBeenCalledWith(expect.objectContaining({ isActive: true, operationalStatus: 'READY', availabilityStatus: 'AVAILABLE' }));
    expect(result.items[0]).not.toHaveProperty('registrationNumber');
    expect(result.items[0].hospital).not.toHaveProperty('ownerUser');
  });
  test('rejects private filters for public callers', async () => {
    await expect(ambulanceService.listAmbulances(null, { isActive: false })).rejects.toMatchObject({ statusCode: 403 });
  });
});
