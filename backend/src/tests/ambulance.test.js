
import Ambulance, {
  AMBULANCE_CATEGORIES,
  AMBULANCE_STATUSES
} from '../models/Ambulance.js';

describe('Ambulance Model', () => {
  test('should create a valid ambulance', async () => {
    const ambulance = new Ambulance({
      vehicleNumber: 'MH12AB1234',
      category: AMBULANCE_CATEGORIES.BLS
    });

    await expect(ambulance.validate()).resolves.toBeUndefined();

    expect(ambulance.status).toBe(AMBULANCE_STATUSES.AVAILABLE);
    expect(ambulance.isActive).toBe(true);
  });

  test('should reject an ambulance without vehicle number', async () => {
    const ambulance = new Ambulance({
      category: AMBULANCE_CATEGORIES.BLS
    });

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.vehicleNumber');
  });

  test('should reject an ambulance without category', async () => {
    const ambulance = new Ambulance({
      vehicleNumber: 'MH12AB1234'
    });

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.category');
  });

  test('should reject an invalid ambulance category', async () => {
    const ambulance = new Ambulance({
      vehicleNumber: 'MH12AB1234',
      category: 'INVALID'
    });

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.category');
  });

  test('should reject an invalid ambulance status', async () => {
    const ambulance = new Ambulance({
      vehicleNumber: 'MH12AB1234',
      category: AMBULANCE_CATEGORIES.BLS,
      status: 'INVALID'
    });

    await expect(ambulance.validate())
      .rejects.toHaveProperty('errors.status');
  });

  test('should accept valid geographic coordinates', async () => {
    const ambulance = new Ambulance({
      vehicleNumber: 'MH12AB1234',
      category: AMBULANCE_CATEGORIES.BLS,
      location: {
        type: 'Point',
        coordinates: [73.8567, 18.5204]
      }
    });

    await expect(ambulance.validate()).resolves.toBeUndefined();
  });

  test('should reject longitude outside valid range', async () => {
    const ambulance = new Ambulance({
      vehicleNumber: 'MH12AB1234',
      category: AMBULANCE_CATEGORIES.BLS,
      location: {
        type: 'Point',
        coordinates: [181, 18.5204]
      }
    });

    await expect(ambulance.validate()).rejects.toMatchObject({
      errors: {
        'location.coordinates': expect.anything()
      }
    });
  });

  test('should reject latitude outside valid range', async () => {
    const ambulance = new Ambulance({
      vehicleNumber: 'MH12AB1234',
      category: AMBULANCE_CATEGORIES.BLS,
      location: {
        type: 'Point',
        coordinates: [73.8567, 91]
      }
    });

    await expect(ambulance.validate()).rejects.toMatchObject({
      errors: {
        'location.coordinates': expect.anything()
      }
    });
  });
});
