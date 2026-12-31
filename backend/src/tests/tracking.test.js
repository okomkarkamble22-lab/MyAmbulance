import mongoose from 'mongoose';
import { jest } from '@jest/globals';
import Booking from '../models/Booking.js';
import Driver from '../models/Driver.js';
import Location from '../models/Location.js';
import Ambulance from '../models/Ambulance.js';
import Hospital from '../models/Hospital.js';
import { AMBULANCE_AVAILABILITY_STATUS, AMBULANCE_OPERATIONAL_STATUS, DRIVER_EMPLOYMENT_STATUS, DRIVER_LICENCE_STATUS, HOSPITAL_APPROVAL_STATUS } from '../utils/constants.js';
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

  test('records pre-dispatch location for an eligible driver and ambulance', async () => {
    const userId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();
    const ambulanceId = new mongoose.Types.ObjectId();
    const hospitalId = new mongoose.Types.ObjectId();
    const recordedAt = new Date();
    jest.spyOn(Driver, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue({
        _id: driverId,
        assignedAmbulance: ambulanceId,
        employmentStatus: DRIVER_EMPLOYMENT_STATUS.ACTIVE,
        licenceVerificationStatus: DRIVER_LICENCE_STATUS.VERIFIED
      })
    });

    jest.spyOn(Ambulance, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue({
        _id: ambulanceId,
        hospital: hospitalId
      })
    });

    jest.spyOn(Hospital, 'exists').mockResolvedValue(true);
    jest.spyOn(Booking, 'exists').mockResolvedValue(null);

    jest.spyOn(Location, 'create').mockResolvedValue({
      location: { coordinates: [73.85, 18.52] },
      accuracy: 10,
      recordedAt
    });

    const result = await trackingService.recordLocation(
      { _id: userId, role: 'DRIVER' },
      {
        ambulanceId: ambulanceId.toString(),
        latitude: 18.52,
        longitude: 73.85,
        accuracy: 10
      }
    );

    expect(result.location).toMatchObject({
      latitude: 18.52,
      longitude: 73.85,
      accuracy: 10,
      recordedAt
    });

    expect(Location.create).toHaveBeenCalledWith(
      expect.objectContaining({
        ambulance: ambulanceId.toString(),
        driver: driverId,
        location: {
          type: 'Point',
          coordinates: [73.85, 18.52]
        }
      })
    );
  });
    test('rejects pre-dispatch location when the ambulance is unavailable', async () => {
    const userId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();
    const ambulanceId = new mongoose.Types.ObjectId();

    jest.spyOn(Driver, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue({
        _id: driverId,
        assignedAmbulance: ambulanceId,
        employmentStatus: DRIVER_EMPLOYMENT_STATUS.ACTIVE,
        licenceVerificationStatus: DRIVER_LICENCE_STATUS.VERIFIED
      })
    });

    jest.spyOn(Ambulance, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(null)
    });

    const create = jest.spyOn(Location, 'create');

    await expect(trackingService.recordLocation(
      { _id: userId, role: 'DRIVER' },
      {
        ambulanceId: ambulanceId.toString(),
        latitude: 18.52,
        longitude: 73.85
      }
    )).rejects.toMatchObject({ statusCode: 409 });

    expect(create).not.toHaveBeenCalled();
  });
    test('rejects pre-dispatch location when the driver or ambulance has an active booking', async () => {
    const userId = new mongoose.Types.ObjectId();
    const driverId = new mongoose.Types.ObjectId();
    const ambulanceId = new mongoose.Types.ObjectId();
    const hospitalId = new mongoose.Types.ObjectId();

    jest.spyOn(Driver, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue({
        _id: driverId,
        assignedAmbulance: ambulanceId,
        employmentStatus: DRIVER_EMPLOYMENT_STATUS.ACTIVE,
        licenceVerificationStatus: DRIVER_LICENCE_STATUS.VERIFIED
      })
    });

    jest.spyOn(Ambulance, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue({
        _id: ambulanceId,
        hospital: hospitalId
      })
    });

    jest.spyOn(Hospital, 'exists').mockResolvedValue(true);
    jest.spyOn(Booking, 'exists').mockResolvedValue({ _id: new mongoose.Types.ObjectId() });

    const create = jest.spyOn(Location, 'create');

    await expect(trackingService.recordLocation(
      { _id: userId, role: 'DRIVER' },
      {
        ambulanceId: ambulanceId.toString(),
        latitude: 18.52,
        longitude: 73.85
      }
    )).rejects.toMatchObject({ statusCode: 409 });

    expect(Booking.exists).toHaveBeenCalledWith({
      $or: [
        { driver: driverId },
        { ambulance: ambulanceId }
      ],
      status: expect.objectContaining({ $in: expect.any(Array) })
    });

    expect(create).not.toHaveBeenCalled();
  });
});