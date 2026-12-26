
import { describe, test, expect } from '@jest/globals';
import { validationResult } from 'express-validator';

import {
  ambulanceQueryValidator,
  availableAmbulanceQueryValidator
} from '../validators/ambulanceValidator.js';

const runValidators = async (validators, query = {}) => {
  const request = { query };

  for (const validator of validators) {
    await validator.run(request);
  }

  return validationResult(request);
};

describe('Ambulance Query Validators', () => {
  describe('ambulanceQueryValidator', () => {
    test('should accept valid pagination and sorting parameters', async () => {
      const errors = await runValidators(ambulanceQueryValidator, {
        page: '2',
        limit: '10',
        sortBy: 'vehicleNumber',
        sortOrder: 'asc',
        category: 'BLS',
        status: 'AVAILABLE',
        hospital: '507f1f77bcf86cd799439011'
      });

      expect(errors.isEmpty()).toBe(true);
    });

    test('should reject an invalid page number', async () => {
      const errors = await runValidators(ambulanceQueryValidator, {
        page: '0'
      });

      expect(errors.isEmpty()).toBe(false);
    });

    test('should reject a limit greater than 100', async () => {
      const errors = await runValidators(ambulanceQueryValidator, {
        limit: '101'
      });

      expect(errors.isEmpty()).toBe(false);
    });

    test('should reject an invalid sort field', async () => {
      const errors = await runValidators(ambulanceQueryValidator, {
        sortBy: 'password'
      });

      expect(errors.isEmpty()).toBe(false);
    });

    test('should reject an invalid hospital ID', async () => {
      const errors = await runValidators(ambulanceQueryValidator, {
        hospital: 'invalid-id'
      });

      expect(errors.isEmpty()).toBe(false);
    });
  });

  describe('availableAmbulanceQueryValidator', () => {
    test('should accept valid category and hospital filters', async () => {
      const errors = await runValidators(
        availableAmbulanceQueryValidator,
        {
          category: 'BLS',
          hospital: '507f1f77bcf86cd799439011'
        }
      );

      expect(errors.isEmpty()).toBe(true);
    });

    test('should accept valid location coordinates', async () => {
      const errors = await runValidators(
        availableAmbulanceQueryValidator,
        {
          longitude: '73.8567',
          latitude: '18.5204'
        }
      );

      expect(errors.isEmpty()).toBe(true);
    });

    test('should reject longitude without latitude', async () => {
      const errors = await runValidators(
        availableAmbulanceQueryValidator,
        {
          longitude: '73.8567'
        }
      );

      expect(errors.isEmpty()).toBe(false);
    });

    test('should reject latitude without longitude', async () => {
      const errors = await runValidators(
        availableAmbulanceQueryValidator,
        {
          latitude: '18.5204'
        }
      );

      expect(errors.isEmpty()).toBe(false);
    });

    test('should reject longitude outside valid range', async () => {
      const errors = await runValidators(
        availableAmbulanceQueryValidator,
        {
          longitude: '181',
          latitude: '18.5204'
        }
      );

      expect(errors.isEmpty()).toBe(false);
    });

    test('should reject latitude outside valid range', async () => {
      const errors = await runValidators(
        availableAmbulanceQueryValidator,
        {
          longitude: '73.8567',
          latitude: '91'
        }
      );

      expect(errors.isEmpty()).toBe(false);
    });

    test('should accept a valid custom maximum distance', async () => {
      const errors = await runValidators(
        availableAmbulanceQueryValidator,
        {
          longitude: '73.8567',
          latitude: '18.5204',
          maxDistance: '5000'
        }
      );

      expect(errors.isEmpty()).toBe(true);
    });

    test('should reject zero maximum distance', async () => {
      const errors = await runValidators(
        availableAmbulanceQueryValidator,
        {
          longitude: '73.8567',
          latitude: '18.5204',
          maxDistance: '0'
        }
      );

      expect(errors.isEmpty()).toBe(false);
    });

    test('should reject maximum distance without coordinates', async () => {
      const errors = await runValidators(
        availableAmbulanceQueryValidator,
        {
          maxDistance: '5000'
        }
      );

      expect(errors.isEmpty()).toBe(false);
    });

    test('should reject an empty longitude', async () => {
      const errors = await runValidators(
        availableAmbulanceQueryValidator,
        {
          longitude: '',
          latitude: '18.5204'
        }
      );

      expect(errors.isEmpty()).toBe(false);
    });

    test('should reject an invalid category', async () => {
      const errors = await runValidators(
        availableAmbulanceQueryValidator,
        {
          category: 'INVALID'
        }
      );

      expect(errors.isEmpty()).toBe(false);
    });
  });
});
