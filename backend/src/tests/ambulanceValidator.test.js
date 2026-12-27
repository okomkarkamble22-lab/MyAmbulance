
import { describe, test, expect } from '@jest/globals';
import { validationResult } from 'express-validator';

import {
  ambulanceListValidator,
  ambulanceSearchValidator,
  ambulanceCreateValidator,
  ambulanceUpdateValidator,
  ambulanceStatusValidator,
  ambulanceAvailabilityValidator
} from '../validators/ambulanceValidator.js';

const runValidators = async (validators, location, data = {}) => {
  const request = { [location]: { ...data } };

  for (const validator of validators) {
    await validator.run(request);
  }

  return validationResult(request);
};

describe('Ambulance List Validators', () => {
  test('accepts valid pagination and filters', async () => {
    const errors = await runValidators(ambulanceListValidator, 'query', {
      page: '2',
      limit: '10',
      category: 'BLS',
      operationalStatus: 'READY',
      availabilityStatus: 'AVAILABLE',
      isActive: 'true',
      hospitalId: '507f1f77bcf86cd799439011'
    });

    expect(errors.isEmpty()).toBe(true);
  });

  test('rejects page zero', async () => {
    const errors = await runValidators(ambulanceListValidator, 'query', {
      page: '0'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects limit greater than 100', async () => {
    const errors = await runValidators(ambulanceListValidator, 'query', {
      limit: '101'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects invalid category', async () => {
    const errors = await runValidators(ambulanceListValidator, 'query', {
      category: 'INVALID'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects invalid operational status', async () => {
    const errors = await runValidators(ambulanceListValidator, 'query', {
      operationalStatus: 'INVALID'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects invalid availability status', async () => {
    const errors = await runValidators(ambulanceListValidator, 'query', {
      availabilityStatus: 'INVALID'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects invalid hospital ID', async () => {
    const errors = await runValidators(ambulanceListValidator, 'query', {
      hospitalId: 'invalid-id'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects invalid facility', async () => {
    const errors = await runValidators(ambulanceListValidator, 'query', {
      facility: 'INVALID'
    });

    expect(errors.isEmpty()).toBe(false);
  });
});

describe('Ambulance Search Validators', () => {
  test('accepts valid coordinates and search filters', async () => {
    const errors = await runValidators(ambulanceSearchValidator, 'query', {
      longitude: '73.8567',
      latitude: '18.5204',
      radiusKm: '25',
      category: 'BLS',
      facility: 'OXYGEN',
      hospitalId: '507f1f77bcf86cd799439011',
      page: '1',
      limit: '10'
    });

    expect(errors.isEmpty()).toBe(true);
  });

  test('rejects missing latitude', async () => {
    const errors = await runValidators(ambulanceSearchValidator, 'query', {
      longitude: '73.8567'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects missing longitude', async () => {
    const errors = await runValidators(ambulanceSearchValidator, 'query', {
      latitude: '18.5204'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects longitude outside valid range', async () => {
    const errors = await runValidators(ambulanceSearchValidator, 'query', {
      longitude: '181',
      latitude: '18.5204'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects latitude outside valid range', async () => {
    const errors = await runValidators(ambulanceSearchValidator, 'query', {
      longitude: '73.8567',
      latitude: '91'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects radius below 1 km', async () => {
    const errors = await runValidators(ambulanceSearchValidator, 'query', {
      longitude: '73.8567',
      latitude: '18.5204',
      radiusKm: '0'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects radius greater than 100 km', async () => {
    const errors = await runValidators(ambulanceSearchValidator, 'query', {
      longitude: '73.8567',
      latitude: '18.5204',
      radiusKm: '101'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects an invalid search category', async () => {
    const errors = await runValidators(ambulanceSearchValidator, 'query', {
      longitude: '73.8567',
      latitude: '18.5204',
      category: 'INVALID'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects invalid search facility', async () => {
    const errors = await runValidators(ambulanceSearchValidator, 'query', {
      longitude: '73.8567',
      latitude: '18.5204',
      facility: 'INVALID'
    });

    expect(errors.isEmpty()).toBe(false);
  });
});

describe('Ambulance Registration Validators', () => {
  test('accepts valid registration data', async () => {
    const errors = await runValidators(ambulanceCreateValidator, 'body', {
      registrationNumber: 'MH12AB1234',
      hospitalId: '507f1f77bcf86cd799439011',
      category: 'BLS',
      facilities: ['OXYGEN', 'STRETCHER'],
      description: 'Basic life support ambulance'
    });

    expect(errors.isEmpty()).toBe(true);
  });

  test('rejects missing registration number', async () => {
    const errors = await runValidators(ambulanceCreateValidator, 'body', {
      hospitalId: '507f1f77bcf86cd799439011',
      category: 'BLS'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects invalid registration number', async () => {
    const errors = await runValidators(ambulanceCreateValidator, 'body', {
      registrationNumber: 'A!',
      hospitalId: '507f1f77bcf86cd799439011',
      category: 'BLS'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects invalid hospital ID', async () => {
    const errors = await runValidators(ambulanceCreateValidator, 'body', {
      registrationNumber: 'MH12AB1234',
      hospitalId: 'invalid',
      category: 'BLS'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects invalid assigned driver ID', async () => {
    const errors = await runValidators(ambulanceCreateValidator, 'body', {
      registrationNumber: 'MH12AB1234',
      hospitalId: '507f1f77bcf86cd799439011',
      assignedDriver: 'invalid',
      category: 'BLS'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('rejects invalid facilities', async () => {
    const errors = await runValidators(ambulanceCreateValidator, 'body', {
      registrationNumber: 'MH12AB1234',
      hospitalId: '507f1f77bcf86cd799439011',
      category: 'BLS',
      facilities: ['INVALID']
    });

    expect(errors.isEmpty()).toBe(false);
  });
});

describe('Ambulance Update and Status Validators', () => {
  test('accepts valid partial update', async () => {
    const errors = await runValidators(ambulanceUpdateValidator, 'body', {
      registrationNumber: 'MH12CD5678',
      category: 'ALS',
      facilities: ['OXYGEN', 'VENTILATOR'],
      description: 'Advanced life support'
    });

    expect(errors.isEmpty()).toBe(true);
  });

  test('accepts valid operational status', async () => {
    const errors = await runValidators(ambulanceStatusValidator, 'body', {
      operationalStatus: 'READY'
    });

    expect(errors.isEmpty()).toBe(true);
  });

  test('rejects invalid operational status', async () => {
    const errors = await runValidators(ambulanceStatusValidator, 'body', {
      operationalStatus: 'INVALID'
    });

    expect(errors.isEmpty()).toBe(false);
  });

  test('accepts valid availability status', async () => {
    const errors = await runValidators(ambulanceAvailabilityValidator, 'body', {
      availabilityStatus: 'AVAILABLE'
    });

    expect(errors.isEmpty()).toBe(true);
  });

  test('rejects invalid availability status', async () => {
    const errors = await runValidators(ambulanceAvailabilityValidator, 'body', {
      availabilityStatus: 'INVALID'
    });

    expect(errors.isEmpty()).toBe(false);
  });
});
describe('Ambulance Vehicle Specification Validators', () => {
  const validRegistration = {
    registrationNumber: 'MH12AB1234',
    hospitalId: '507f1f77bcf86cd799439011',
    category: 'BLS'
  };

  const validSpecifications = {
    vehicleModel: 'Traveller',
    manufacturer: 'Force Motors',
    manufacturingYear: 2024,
    seatingCapacity: 5
  };

  test('accepts valid vehicle specifications during registration', async () => {
    const errors = await runValidators(
      ambulanceCreateValidator,
      'body',
      {
        ...validRegistration,
        ...validSpecifications
      }
    );

    expect(errors.isEmpty()).toBe(true);
  });

  test('accepts valid vehicle specifications during update', async () => {
    const errors = await runValidators(
      ambulanceUpdateValidator,
      'body',
      validSpecifications
    );

    expect(errors.isEmpty()).toBe(true);
  });

  const invalidSpecifications = [
    ['vehicleModel', 'A'.repeat(101)],
    ['vehicleModel', ''],
    ['manufacturer', 'A'.repeat(101)],
    ['manufacturer', ''],
    ['manufacturingYear', 1899],
    ['manufacturingYear', new Date().getFullYear() + 1],
    ['manufacturingYear', 2024.5],
    ['seatingCapacity', 0],
    ['seatingCapacity', -1],
    ['seatingCapacity', 2.5]
  ];

  test.each(invalidSpecifications)(
    'rejects invalid registration field %s with value %s',
    async (field, value) => {
      const errors = await runValidators(
        ambulanceCreateValidator,
        'body',
        {
          ...validRegistration,
          [field]: value
        }
      );

      expect(errors.mapped()[field]).toBeDefined();
    }
  );

  test.each(invalidSpecifications)(
    'rejects invalid update field %s with value %s',
    async (field, value) => {
      const errors = await runValidators(
        ambulanceUpdateValidator,
        'body',
        {
          [field]: value
        }
      );

      expect(errors.mapped()[field]).toBeDefined();
    }
  );
});

describe('Ambulance Registration Number Search Validators', () => {
  test.each(['MH12AB1234', 'MH12', 'MH-12 AB'])(
    'accepts registration number search %s',
    async (registrationNumber) => {
      const errors = await runValidators(
        ambulanceListValidator,
        'query',
        { registrationNumber }
      );

      expect(errors.isEmpty()).toBe(true);
    }
  );

  test.each(['', 'MH12@1234', '.*', 'A'.repeat(33)])(
    'rejects invalid registration number search %s',
    async (registrationNumber) => {
      const errors = await runValidators(
        ambulanceListValidator,
        'query',
        { registrationNumber }
      );

      expect(errors.mapped().registrationNumber).toBeDefined();
    }
  );
});