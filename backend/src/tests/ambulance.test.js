import { jest } from '@jest/globals';
import mongoose from 'mongoose';
import Ambulance from '../models/Ambulance.js';
import Hospital from '../models/Hospital.js';
import {
  AMBULANCE_CATEGORIES,
  AMBULANCE_FACILITIES,
  AMBULANCE_OPERATIONAL_STATUS,
  AMBULANCE_AVAILABILITY_STATUS
} from '../utils/constants.js';

const hospitalId = new mongoose.Types.ObjectId();

describe('Ambulance Model', () => {
  beforeEach(() => {
    jest.spyOn(Hospital, 'exists').mockResolvedValue({ _id: hospitalId });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const validAmbulance = (overrides = {}) => new Ambulance({
    registrationNumber: 'MH12AB1234',
    hospital: hospitalId,
    category: AMBULANCE_CATEGORIES[0],
    ...overrides
  });

  test('should create a valid ambulance with safe default values', async () => {
    const ambulance = validAmbulance();

    await expect(ambulance.validate()).resolves.toBeUndefined();

    expect(ambulance.registrationNumber).toBe('MH12AB1234');
    expect(ambulance.isActive).toBe(false);
    expect(ambulance.operationalStatus).toBe(
      AMBULANCE_OPERATIONAL_STATUS.OUT_OF_SERVICE
    );
    expect(ambulance.availabilityStatus).toBe(
      AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE
    );
    expect(ambulance.facilities).toEqual([]);
  });

  test('should trim and uppercase the registration number', () => {
    const ambulance = validAmbulance({
      registrationNumber: ' mh12ab1234 '
    });

    expect(ambulance.registrationNumber).toBe('MH12AB1234');
  });

  test('should reject an ambulance without registration number', async () => {
    const ambulance = validAmbulance({ registrationNumber: undefined });

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.registrationNumber');
  });

  test('should reject an ambulance without hospital', async () => {
    const ambulance = validAmbulance({ hospital: undefined });

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.hospital');
  });

  test('should reject a non-existent hospital', async () => {
    Hospital.exists.mockResolvedValue(null);

    const ambulance = validAmbulance();

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.hospital');
  });

  test('should reject an ambulance without category', async () => {
    const ambulance = validAmbulance({ category: undefined });

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.category');
  });

  test('should reject an invalid ambulance category', async () => {
    const ambulance = validAmbulance({ category: 'INVALID' });

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.category');
  });

  test('should reject an invalid operational status', async () => {
    const ambulance = validAmbulance({
      operationalStatus: 'INVALID'
    });

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.operationalStatus');
  });

  test('should reject an invalid availability status', async () => {
    const ambulance = validAmbulance({
      availabilityStatus: 'INVALID'
    });

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.availabilityStatus');
  });

    test('should reject an invalid facility', async () => {
    const ambulance = validAmbulance({
      facilities: ['INVALID_FACILITY']
    });

    await expect(ambulance.validate()).rejects.toMatchObject({
      errors: {
        'facilities.0': expect.anything()
      }
    });
  });

  test('should reject duplicate facilities', async () => {
    const ambulance = validAmbulance({
      facilities: [
        AMBULANCE_FACILITIES[0],
        AMBULANCE_FACILITIES[0]
      ]
    });

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.facilities');
  });

  test('should accept valid facilities', async () => {
    const ambulance = validAmbulance({
      facilities: AMBULANCE_FACILITIES.slice(0, 2)
    });

    await expect(ambulance.validate()).resolves.toBeUndefined();
  });

  test('should reject AVAILABLE status for an inactive ambulance', async () => {
    const ambulance = validAmbulance({
      isActive: false,
      operationalStatus: AMBULANCE_OPERATIONAL_STATUS.READY,
      availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE
    });

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.availabilityStatus');
  });

  test('should reject AVAILABLE status when ambulance is not READY', async () => {
    const ambulance = validAmbulance({
      isActive: true,
      operationalStatus: AMBULANCE_OPERATIONAL_STATUS.MAINTENANCE,
      availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE
    });

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.availabilityStatus');
  });

  test('should accept AVAILABLE status for an active READY ambulance', async () => {
    const ambulance = validAmbulance({
      isActive: true,
      operationalStatus: AMBULANCE_OPERATIONAL_STATUS.READY,
      availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE
    });

    await expect(ambulance.validate()).resolves.toBeUndefined();
  });

    test('should reject registration numbers longer than 32 characters', async () => {
    const ambulance = validAmbulance({
      registrationNumber: 'A'.repeat(33)
    });

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.registrationNumber');
  });

  test('should accept valid vehicle specifications', async () => {
    const ambulance = validAmbulance({
      vehicleModel: 'Traveller',
      manufacturer: 'Force Motors',
      manufacturingYear: 2024,
      seatingCapacity: 5
    });

    await expect(ambulance.validate()).resolves.toBeUndefined();

    expect(ambulance.vehicleModel).toBe('Traveller');
    expect(ambulance.manufacturer).toBe('Force Motors');
    expect(ambulance.manufacturingYear).toBe(2024);
    expect(ambulance.seatingCapacity).toBe(5);
  });

  test('should allow ambulances without optional vehicle specifications', async () => {
    const ambulance = validAmbulance();

    await expect(ambulance.validate()).resolves.toBeUndefined();
  });

  test.each([1899, new Date().getFullYear() + 1, 2024.5])(
    'should reject invalid manufacturing year %s',
    async (year) => {
      const ambulance = validAmbulance({
        manufacturingYear: year
      });

      await expect(ambulance.validate())
        .rejects.toHaveProperty('errors.manufacturingYear');
    }
  );

  test.each([0, -1, 2.5])(
    'should reject invalid seating capacity %s',
    async (capacity) => {
      const ambulance = validAmbulance({
        seatingCapacity: capacity
      });

      await expect(ambulance.validate())
        .rejects.toHaveProperty('errors.seatingCapacity');
    }
  );

  test('should reject vehicle model longer than 100 characters', async () => {
    const ambulance = validAmbulance({
      vehicleModel: 'A'.repeat(101)
    });

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.vehicleModel');
  });

  test('should reject manufacturer longer than 100 characters', async () => {
    const ambulance = validAmbulance({
      manufacturer: 'A'.repeat(101)
    });

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.manufacturer');
  });
});
