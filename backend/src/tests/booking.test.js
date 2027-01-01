
import mongoose from 'mongoose';
import { jest } from '@jest/globals';
import Booking from '../models/Booking.js';
import Ambulance from '../models/Ambulance.js';
import Hospital from '../models/Hospital.js';
import Driver from '../models/Driver.js';
import User, { USER_ROLES } from '../models/User.js';
import Location from '../models/Location.js';
import bookingService from '../services/bookingService.js';
import {
  registerDriverSocket,
  unregisterDriverSocket
} from '../sockets/driverPresence.js';
import {
  AMBULANCE_AVAILABILITY_STATUS,
  BOOKING_STATUS
} from '../utils/constants.js';

const userId = new mongoose.Types.ObjectId();
const otherUserId = new mongoose.Types.ObjectId();
const ambulanceId = new mongoose.Types.ObjectId();
const hospitalId = new mongoose.Types.ObjectId();
const driverId = new mongoose.Types.ObjectId();
const driverUserId = new mongoose.Types.ObjectId();

const input = {
  ambulanceId: ambulanceId.toString(),
  destinationHospitalId: hospitalId.toString(),
  requestedCategory: 'ALS',
  requiredFacilities: ['OXYGEN'],
  pickup: {
    description: 'Main entrance',
    latitude: 18.52,
    longitude: 73.85
  }
};

const ambulance = () => ({
  _id: ambulanceId,
  hospital: hospitalId,
  assignedDriver: driverId,
  isActive: true,
  operationalStatus: 'READY',
  availabilityStatus: 'AVAILABLE',
  category: 'ALS',
  facilities: ['OXYGEN', 'STRETCHER']
});

const hospital = () => ({
  _id: hospitalId,
  isActive: true,
  approvalStatus: 'APPROVED'
});

const activeDriver = () => ({
  _id: driverId,
  user: driverUserId,
  assignedAmbulance: ambulanceId,
  employmentStatus: 'ACTIVE',
  licenceVerificationStatus: 'VERIFIED'
});

const query = (value) => ({
  select: jest.fn().mockReturnThis(),
  session: jest.fn().mockResolvedValue(value),
  then(resolve, reject) {
    return Promise.resolve(value).then(resolve, reject);
  }
});

const sessionMock = () => ({
  withTransaction: jest.fn(async (callback) => callback()),
  endSession: jest.fn()
});

const mockFreshLocation = () => {
  jest.spyOn(Location, 'findOne').mockReturnValue({
    sort: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    session: jest.fn().mockReturnThis(),
    then(resolve, reject) {
      return Promise.resolve({
        recordedAt: new Date(),
        location: {
          coordinates: [73.85, 18.52]
        }
      }).then(resolve, reject);
    }
  });
};

const setupCreate = ({
  reserve = async () => ambulance(),
  booking = null
} = {}) => {
  const sessions = [];

  jest.spyOn(mongoose, 'startSession')
    .mockImplementation(async () => {
      const session = sessionMock();
      sessions.push(session);
      return session;
    });

  jest.spyOn(Ambulance, 'findById')
    .mockReturnValue(query(ambulance()));

  jest.spyOn(Ambulance, 'findOneAndUpdate')
    .mockImplementation(reserve);

  jest.spyOn(Hospital, 'findById')
    .mockImplementation(() => query(hospital()));

  jest.spyOn(Driver, 'findById')
    .mockReturnValue(query(activeDriver()));

  jest.spyOn(User, 'findById')
    .mockImplementation((id) => {
      if (String(id) === driverUserId.toString()) {
        return query({
          isActive: true,
          isVerified: true
        });
      }

      return query({
        isActive: true,
        isVerified: true,
        role: USER_ROLES.PATIENT
      });
    });

  jest.spyOn(Booking, 'findOne')
    .mockReturnValue(query(null));

  jest.spyOn(Booking, 'exists')
    .mockReturnValue(query(null));

  mockFreshLocation();

  registerDriverSocket(driverId.toString(), 'booking-test-socket');

  const createdBooking = booking || {
    _id: new mongoose.Types.ObjectId(),
    bookingReference: 'MA-TEST01',
    ambulance: ambulanceId,
    driver: driverId,
    destinationHospital: hospitalId,
    pickup: {
      description: input.pickup.description,
      location: {
        coordinates: [
          input.pickup.longitude,
          input.pickup.latitude
        ]
      }
    },
    requestedCategory: input.requestedCategory,
    requiredFacilities: input.requiredFacilities,
    status: BOOKING_STATUS.PENDING
  };

  jest.spyOn(Booking, 'create')
    .mockResolvedValue([createdBooking]);

  return {
    get session() {
      return sessions[0];
    },
    sessions,
    createdBooking
  };
};

describe('Booking management service', () => {
  afterEach(() => {
    unregisterDriverSocket(
      driverId.toString(),
      'booking-test-socket'
    );

    jest.restoreAllMocks();
  });

  test('creates a verified User booking, reserves atomically, and returns a safe projection', async () => {
    const { createdBooking } = setupCreate();

    const result = await bookingService.createBooking(
      { _id: userId, role: USER_ROLES.PATIENT },
      input,
      'request-1'
    );

    expect(Ambulance.findOneAndUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        availabilityStatus: 'AVAILABLE',
        isActive: true
      }),
      {
        $set: {
          availabilityStatus: 'RESERVED'
        }
      },
      expect.objectContaining({
        runValidators: true,
        session: expect.any(Object)
      })
    );

    expect(Booking.create).toHaveBeenCalledWith(
      [
        expect.objectContaining({
          user: userId,
          driver: driverId,
          idempotencyKey: 'request-1'
        })
      ],
      { session: expect.any(Object) }
    );

    expect(result).toMatchObject({
      id: createdBooking._id.toString(),
      status: 'PENDING',
      ambulanceId: ambulanceId.toString()
    });

    expect(result).not.toHaveProperty('user');
  });

  test('rejects non-PATIENT, inactive, or unverified booking Users', async () => {
    await expect(
      bookingService.createBooking(
        { _id: userId, role: USER_ROLES.DRIVER },
        input
      )
    ).rejects.toMatchObject({
      statusCode: 403
    });

    jest.spyOn(User, 'findById').mockReturnValue(
      query({
        isActive: true,
        isVerified: false,
        role: USER_ROLES.PATIENT
      })
    );

    await expect(
      bookingService.createBooking(
        { _id: userId, role: USER_ROLES.PATIENT },
        input
      )
    ).rejects.toMatchObject({
      statusCode: 403
    });
  });

  test('rejects unavailable inventory and incompatible category or facilities', async () => {
    const unavailable = setupCreate();

    jest.spyOn(Ambulance, 'findById').mockReturnValue(
      query({
        ...ambulance(),
        availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.RESERVED
      })
    );

    await expect(
      bookingService.createBooking(
        { _id: userId, role: USER_ROLES.PATIENT },
        input
      )
    ).rejects.toMatchObject({
      statusCode: 409
    });

    expect(Booking.create).not.toHaveBeenCalled();
    expect(unavailable.session.endSession).toHaveBeenCalled();

    jest.restoreAllMocks();
    setupCreate();

    jest.spyOn(Ambulance, 'findById').mockReturnValue(
      query({
        ...ambulance(),
        category: 'BLS'
      })
    );

    await expect(
      bookingService.createBooking(
        { _id: userId, role: USER_ROLES.PATIENT },
        input
      )
    ).rejects.toMatchObject({
      statusCode: 409
    });

    jest.restoreAllMocks();
    setupCreate();

    jest.spyOn(Ambulance, 'findById').mockReturnValue(
      query({
        ...ambulance(),
        facilities: []
      })
    );

    await expect(
      bookingService.createBooking(
        { _id: userId, role: USER_ROLES.PATIENT },
        input
      )
    ).rejects.toMatchObject({
      statusCode: 409
    });
  });

  test('concurrent Users cannot both reserve one Ambulance', async () => {
    let reservationAttempts = 0;

    setupCreate({
      reserve: jest.fn(async () => (
        ++reservationAttempts === 1 ? ambulance() : null
      ))
    });

    const results = await Promise.allSettled([
      bookingService.createBooking(
        { _id: userId, role: USER_ROLES.PATIENT },
        input
      ),
      bookingService.createBooking(
        { _id: otherUserId, role: USER_ROLES.PATIENT },
        input
      )
    ]);

    expect(
      results.filter((result) => result.status === 'fulfilled')
    ).toHaveLength(1);

    expect(
      results.filter((result) => result.status === 'rejected')
    ).toHaveLength(1);

    expect(Booking.create).toHaveBeenCalledTimes(1);
  });

  test('same idempotency key and payload returns the existing booking', async () => {
    const existing = {
      _id: new mongoose.Types.ObjectId(),
      bookingReference: 'MA-EXIST01',
      ambulance: ambulanceId,
      driver: driverId,
      destinationHospital: hospitalId,
      pickup: {
        description: input.pickup.description,
        location: {
          coordinates: [
            input.pickup.longitude,
            input.pickup.latitude
          ]
        }
      },
      requestedCategory: input.requestedCategory,
      requiredFacilities: input.requiredFacilities,
      status: 'PENDING'
    };

    jest.spyOn(User, 'findById').mockReturnValue(
      query({
        isActive: true,
        isVerified: true,
        role: USER_ROLES.PATIENT
      })
    );

    jest.spyOn(Booking, 'findOne').mockReturnValue({
      select: jest.fn().mockResolvedValue(existing)
    });

    const create = jest.spyOn(Booking, 'create');

    const result = await bookingService.createBooking(
      { _id: userId, role: USER_ROLES.PATIENT },
      input,
      'request-1'
    );

    expect(result.id).toBe(existing._id.toString());
    expect(create).not.toHaveBeenCalled();

    await expect(
      bookingService.createBooking(
        { _id: userId, role: USER_ROLES.PATIENT },
        {
          ...input,
          pickup: {
            ...input.pickup,
            description: 'Different pickup'
          }
        },
        'request-1'
      )
    ).rejects.toMatchObject({
      statusCode: 409
    });
  });

  test('transaction-unavailable deployments fail explicitly without a non-transactional fallback', async () => {
    jest.spyOn(User, 'findById').mockReturnValue(
      query({
        isActive: true,
        isVerified: true,
        role: USER_ROLES.PATIENT
      })
    );

    jest.spyOn(mongoose, 'startSession').mockResolvedValue({
      withTransaction: jest.fn().mockRejectedValue({
        code: 20,
        message: 'Transaction numbers are only allowed on a replica set member or mongos'
      }),
      endSession: jest.fn()
    });

    const reserve = jest.spyOn(Ambulance, 'findOneAndUpdate');

    await expect(
      bookingService.createBooking(
        { _id: userId, role: USER_ROLES.PATIENT },
        input
      )
    ).rejects.toMatchObject({
      statusCode: 503
    });

    expect(reserve).not.toHaveBeenCalled();
  });

  test('list queries are scoped by User and pagination is applied', async () => {
    const item = {
      _id: new mongoose.Types.ObjectId(),
      status: 'PENDING',
      ambulance: ambulanceId,
      destinationHospital: hospitalId
    };

    const find = jest.spyOn(Booking, 'find').mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([item])
    });

    jest.spyOn(Booking, 'countDocuments').mockResolvedValue(1);

    const result = await bookingService.listBookings(
      { _id: userId, role: USER_ROLES.PATIENT },
      { page: 2, limit: 5 }
    );

    expect(find).toHaveBeenCalledWith({
      user: userId
    });

    expect(result).toMatchObject({
      page: 2,
      limit: 5,
      total: 1
    });
  });

  test('Driver and Hospital list queries are restricted to their linked bookings', async () => {
    const driverBookings = jest.spyOn(Booking, 'find').mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      skip: jest.fn().mockReturnThis(),
      limit: jest.fn().mockResolvedValue([])
    });

    jest.spyOn(Booking, 'countDocuments').mockResolvedValue(0);
    jest.spyOn(Driver, 'findOne').mockResolvedValue({
      _id: driverId
    });

    await bookingService.listBookings({
      _id: driverUserId,
      role: USER_ROLES.DRIVER
    });

    expect(driverBookings).toHaveBeenLastCalledWith({
      driver: driverId
    });

    jest.spyOn(Hospital, 'distinct').mockResolvedValue([hospitalId]);
    jest.spyOn(Ambulance, 'distinct').mockResolvedValue([ambulanceId]);

    await bookingService.listBookings({
      _id: userId,
      role: USER_ROLES.HOSPITAL
    });

    expect(driverBookings).toHaveBeenLastCalledWith({
      $or: [
        { ambulance: { $in: [ambulanceId] } },
        { destinationHospital: { $in: [hospitalId] } }
      ]
    });
  });

  test('cancellation follows transitions and releases ambulance in the same transaction', async () => {
    const booking = {
      _id: new mongoose.Types.ObjectId(),
      user: userId,
      ambulance: ambulanceId,
      status: BOOKING_STATUS.PENDING,
      save: jest.fn().mockResolvedValue(undefined)
    };

    const session = sessionMock();

    jest.spyOn(mongoose, 'startSession').mockResolvedValue(session);
    jest.spyOn(Booking, 'findById').mockReturnValue({
      session: jest.fn().mockResolvedValue(booking)
    });

    jest.spyOn(Ambulance, 'findById').mockReturnValue(
      query(ambulance())
    );

    jest.spyOn(Hospital, 'findById').mockReturnValue(
      query(hospital())
    );

    jest.spyOn(Driver, 'findById').mockReturnValue(
      query(activeDriver())
    );

    jest.spyOn(User, 'findById').mockReturnValue(
      query({
        isActive: true,
        isVerified: true
      })
    );

    const release = jest.spyOn(Ambulance, 'updateOne')
      .mockResolvedValue({ modifiedCount: 1 });

    const result = await bookingService.transitionBooking(
      booking._id,
      { _id: userId, role: USER_ROLES.PATIENT },
      BOOKING_STATUS.CANCELLED,
      'Changed plans'
    );

    expect(booking.status).toBe('CANCELLED');

    expect(booking.cancellation).toMatchObject({
      by: userId,
      reason: 'Changed plans'
    });

    expect(booking.cancelledAt).toBeInstanceOf(Date);

    expect(release).toHaveBeenCalledWith(
      { _id: ambulanceId },
      {
        $set: {
          availabilityStatus: 'AVAILABLE'
        }
      },
      {
        session,
        runValidators: true
      }
    );

    expect(result.status).toBe('CANCELLED');
  });

  test('assigned Driver can complete an active booking and release eligible inventory', async () => {
    const booking = {
      _id: new mongoose.Types.ObjectId(),
      user: userId,
      ambulance: ambulanceId,
      driver: driverId,
      status: BOOKING_STATUS.IN_PROGRESS,
      save: jest.fn().mockResolvedValue(undefined)
    };

    const session = sessionMock();

    jest.spyOn(mongoose, 'startSession').mockResolvedValue(session);

    jest.spyOn(Booking, 'findById').mockReturnValue({
      session: jest.fn().mockResolvedValue(booking)
    });

    jest.spyOn(Driver, 'findOne').mockResolvedValue({
      _id: driverId
    });

    jest.spyOn(Ambulance, 'findById').mockReturnValue(
      query(ambulance())
    );

    jest.spyOn(Hospital, 'findById').mockReturnValue(
      query(hospital())
    );

    jest.spyOn(Driver, 'findById').mockReturnValue(
      query(activeDriver())
    );

    jest.spyOn(User, 'findById').mockReturnValue(
      query({
        isActive: true,
        isVerified: true
      })
    );

    const release = jest.spyOn(Ambulance, 'updateOne')
      .mockResolvedValue({ modifiedCount: 1 });

    const result = await bookingService.transitionBooking(
      booking._id,
      { _id: driverUserId, role: USER_ROLES.DRIVER },
      BOOKING_STATUS.COMPLETED
    );

    expect(result.status).toBe('COMPLETED');
    expect(booking.completedAt).toBeInstanceOf(Date);

    expect(release).toHaveBeenCalledWith(
      { _id: ambulanceId },
      {
        $set: {
          availabilityStatus: 'AVAILABLE'
        }
      },
      {
        session,
        runValidators: true
      }
    );
  });

  test('rejects unauthorized cancellation and invalid terminal transitions', async () => {
    const booking = {
      _id: new mongoose.Types.ObjectId(),
      user: otherUserId,
      ambulance: ambulanceId,
      status: 'PENDING'
    };

    const session = sessionMock();

    jest.spyOn(mongoose, 'startSession').mockResolvedValue(session);

    jest.spyOn(Booking, 'findById').mockReturnValue({
      session: jest.fn().mockResolvedValue(booking)
    });

    await expect(
      bookingService.transitionBooking(
        booking._id,
        { _id: userId, role: USER_ROLES.PATIENT },
        'CANCELLED'
      )
    ).rejects.toMatchObject({
      statusCode: 404
    });

    booking.user = userId;
    booking.status = 'COMPLETED';

    await expect(
      bookingService.transitionBooking(
        booking._id,
        { _id: userId, role: USER_ROLES.ADMIN },
        'PENDING'
      )
    ).rejects.toMatchObject({
      statusCode: 409
    });
  });
});
