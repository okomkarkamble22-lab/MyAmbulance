import mongoose from 'mongoose';
import { jest } from '@jest/globals';
import Booking from '../models/Booking.js';
import Driver from '../models/Driver.js';
import Location from '../models/Location.js';
import trackingService from '../services/trackingService.js';

describe('tracking service authorization and freshness', () => {
  afterEach(() => jest.restoreAllMocks());

  test('marks a location older than one minute as stale', async () => {
    const bookingId = new mongoose.Types.ObjectId();
    const userId = new mongoose.Types.ObjectId();
    jest.spyOn(Booking, 'findById').mockResolvedValue({ user: userId });
    jest.spyOn(Location, 'findOne').mockReturnValue({
      sort: jest.fn().mockResolvedValue({
        location: { coordinates: [73.85, 18.52] },
        recordedAt: new Date(Date.now() - 61_000)
      })
    });

    const result = await trackingService.getBookingLocation(bookingId, { role: 'PATIENT', _id: userId });

    expect(result.location).toMatchObject({ latitude: 18.52, longitude: 73.85, isStale: true });
  });

  test('does not let a Driver attach a location to a different assigned ambulance booking', async () => {
    const assignedAmbulance = new mongoose.Types.ObjectId();
    const otherAmbulance = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();
    jest.spyOn(Driver, 'findOne').mockReturnValue({ _id: driverId, assignedAmbulance, select: jest.fn().mockResolvedValue({ _id: driverId, assignedAmbulance }) });
    jest.spyOn(Booking, 'findById').mockResolvedValue({ driver: driverId, ambulance: otherAmbulance });
    const create = jest.spyOn(Location, 'create');

    await expect(trackingService.recordLocation(
      { _id: new mongoose.Types.ObjectId(), role: 'DRIVER' },
      { ambulanceId: assignedAmbulance.toString(), bookingId: new mongoose.Types.ObjectId().toString(), latitude: 18.52, longitude: 73.85 }
    )).rejects.toMatchObject({ statusCode: 403 });
    expect(create).not.toHaveBeenCalled();
  });
});
