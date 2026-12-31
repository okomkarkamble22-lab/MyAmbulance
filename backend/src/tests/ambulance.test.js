import mongoose from 'mongoose';
import Ambulance, { AMBULANCE_CATEGORIES } from '../models/Ambulance.js';

describe('Ambulance model', () => {
  const hospital = new mongoose.Types.ObjectId();
  test('validates the current registration, hospital and category contract', async () => {
    const ambulance = new Ambulance({ registrationNumber: 'MH12AB1234', hospital, category: AMBULANCE_CATEGORIES.BLS });
    expect(ambulance.validateSync()).toBeUndefined();
    expect(ambulance.operationalStatus).toBe('OUT_OF_SERVICE');
    expect(ambulance.availabilityStatus).toBe('UNAVAILABLE');
    expect(ambulance.isActive).toBe(false);
  });
  test('requires registration number and hospital', async () => {
    const error = new Ambulance({ category: AMBULANCE_CATEGORIES.BLS }).validateSync();
    expect(error.errors.registrationNumber).toBeDefined();
    expect(error.errors.hospital).toBeDefined();
  });
  test('rejects an invalid category', async () => {
    const error = new Ambulance({ registrationNumber: 'A-1', hospital, category: 'INVALID' }).validateSync();
    expect(error.errors.category).toBeDefined();
  });
});
