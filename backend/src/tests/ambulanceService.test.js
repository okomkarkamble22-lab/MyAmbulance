
import { jest } from '@jest/globals';
import mongoose from 'mongoose';

import Ambulance from '../models/Ambulance.js';
import Hospital from '../models/Hospital.js';
import Driver from '../models/Driver.js';
import Booking from '../models/Booking.js';
import Location from '../models/Location.js';
import User from '../models/User.js';
import ambulanceService from '../services/ambulanceService.js';

const ambulanceId = new mongoose.Types.ObjectId();
const hospitalId = new mongoose.Types.ObjectId();
const driverId = new mongoose.Types.ObjectId();
const ownerId = new mongoose.Types.ObjectId();

const admin = {
  _id: new mongoose.Types.ObjectId(),
  role: 'ADMIN'
};

const hospitalUser = {
  _id: ownerId,
  role: 'HOSPITAL'
};

const patient = {
  _id: new mongoose.Types.ObjectId(),
  role: 'PATIENT'
};

const hospital = {
  _id: hospitalId,
  ownerUser: ownerId,
  isActive: true,
  approvalStatus: 'APPROVED'
};

const input = {
  registrationNumber: 'mh12ab1234',
  hospitalId: hospitalId.toString(),
  category: 'BLS',
  facilities: ['OXYGEN']
};

const makeAmbulance = (overrides = {}) => {
  const ambulance = new Ambulance({
    _id: ambulanceId,
    registrationNumber: 'MH12AB1234',
    hospital: hospitalId,
    category: 'BLS',
    facilities: ['OXYGEN'],
    isActive: true,
    operationalStatus: 'READY',
    availabilityStatus: 'AVAILABLE',
    ...overrides
  });

  jest.spyOn(ambulance, 'save').mockResolvedValue(ambulance);
  jest.spyOn(ambulance, 'populate').mockResolvedValue(ambulance);

  return ambulance;
};

const mockHospital = (record = hospital) => {
  jest.spyOn(Hospital, 'findById').mockReturnValue({
    select: jest.fn().mockResolvedValue(record)
  });
};

const mockTransaction = () => {
  const session = {
    withTransaction: jest.fn(async (work) => work()),
    endSession: jest.fn().mockResolvedValue(undefined)
  };

  jest.spyOn(mongoose, 'startSession').mockResolvedValue(session);

  return session;
};

describe('Ambulance Service', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('registerAmbulance', () => {
    test('registers an ambulance with safe initial defaults', async () => {
      mockHospital();

      const create = jest.spyOn(Ambulance, 'create')
        .mockImplementation(async (fields) => new Ambulance(fields));

      const result = await ambulanceService.registerAmbulance(admin, input);

      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          registrationNumber: 'MH12AB1234',
          isActive: false,
          operationalStatus: 'OUT_OF_SERVICE',
          availabilityStatus: 'UNAVAILABLE'
        })
      );

      expect(result.registrationNumber).toBe('MH12AB1234');
    });

    test('rejects registration by a patient', async () => {
      await expect(
        ambulanceService.registerAmbulance(patient, input)
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    test('rejects registration for another hospital', async () => {
      mockHospital({
        ...hospital,
        ownerUser: new mongoose.Types.ObjectId()
      });

      await expect(
        ambulanceService.registerAmbulance(hospitalUser, input)
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    test('rejects a missing hospital', async () => {
      mockHospital(null);

      await expect(
        ambulanceService.registerAmbulance(admin, input)
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    test('rejects duplicate registration numbers', async () => {
      mockHospital();

      jest.spyOn(Ambulance, 'create').mockRejectedValue({
        code: 11000
      });

      await expect(
        ambulanceService.registerAmbulance(admin, input)
      ).rejects.toMatchObject({ statusCode: 409 });
    });

    test('does not allow unsafe initial availability', async () => {
      mockHospital();

      const create = jest.spyOn(Ambulance, 'create')
        .mockImplementation(async (fields) => new Ambulance(fields));

      await ambulanceService.registerAmbulance(admin, {
        ...input,
        isActive: true,
        operationalStatus: 'READY',
        availabilityStatus: 'AVAILABLE'
      });

      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          isActive: false,
          operationalStatus: 'OUT_OF_SERVICE',
          availabilityStatus: 'UNAVAILABLE'
        })
      );
    });
  });

  describe('listAmbulances', () => {
    const mockList = (items = [], total = 0) => {
      const populate = jest.fn().mockResolvedValue(items);
      const limit = jest.fn().mockReturnValue({ populate });
      const skip = jest.fn().mockReturnValue({ limit });
      const sort = jest.fn().mockReturnValue({ skip });

      const find = jest.spyOn(Ambulance, 'find')
        .mockReturnValue({ sort });

      jest.spyOn(Ambulance, 'countDocuments')
        .mockResolvedValue(total);

      return { find, sort, skip, limit };
    };

    test('returns default pagination for administrators', async () => {
      const mocks = mockList([], 25);

      const result = await ambulanceService.listAmbulances(admin);

      expect(mocks.skip).toHaveBeenCalledWith(0);
      expect(mocks.limit).toHaveBeenCalledWith(20);

      expect(result).toMatchObject({
        items: [],
        page: 1,
        limit: 20,
        total: 25
      });
    });

    test('applies category and pagination filters', async () => {
      const mocks = mockList();

      await ambulanceService.listAmbulances(admin, {
        category: 'ALS',
        page: 2,
        limit: 5
      });

      expect(mocks.find).toHaveBeenCalledWith(
        expect.objectContaining({ category: 'ALS' })
      );

      expect(mocks.skip).toHaveBeenCalledWith(5);
      expect(mocks.limit).toHaveBeenCalledWith(5);
    });

    test('restricts public discovery to eligible driver assignments', async () => {
  jest.spyOn(Hospital, 'distinct')
    .mockResolvedValue([hospitalId]);

  jest.spyOn(Driver, 'aggregate')
    .mockResolvedValue([
      {
        _id: driverId,
        assignedAmbulance: ambulanceId
      }
    ]);

  const mocks = mockList();

  await ambulanceService.listAmbulances(null);

  expect(mocks.find).toHaveBeenCalledWith(
    expect.objectContaining({
      isActive: true,
      operationalStatus: 'READY',
      availabilityStatus: 'AVAILABLE',
      hospital: { $in: [hospitalId] },
      $or: [
        {
          _id: ambulanceId,
          assignedDriver: driverId
        }
      ]
    })
  );
});

    test('rejects private filters from public users', async () => {
      await expect(
        ambulanceService.listAmbulances(null, {
          isActive: false
        })
      ).rejects.toMatchObject({ statusCode: 403 });
    });
  });

  describe('getAmbulance', () => {
    test('rejects an invalid ambulance ID', async () => {
      await expect(
        ambulanceService.getAmbulance('invalid-id', admin)
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    test('returns 404 for a missing ambulance', async () => {
      jest.spyOn(Ambulance, 'findById').mockResolvedValue(null);

      await expect(
        ambulanceService.getAmbulance(ambulanceId, admin)
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    test('returns management details to administrators', async () => {
      const ambulance = makeAmbulance();

      jest.spyOn(Ambulance, 'findById')
        .mockResolvedValue(ambulance);

      const result = await ambulanceService.getAmbulance(
        ambulanceId,
        admin
      );

      expect(result.registrationNumber).toBe('MH12AB1234');
    });

    test('hides inactive ambulances from public users', async () => {
  const ambulance = makeAmbulance({
    isActive: false,
    availabilityStatus: 'UNAVAILABLE'
  });

  jest.spyOn(Hospital, 'distinct')
    .mockResolvedValue([hospitalId]);

  jest.spyOn(Driver, 'aggregate')
    .mockResolvedValue([]);

  jest.spyOn(Ambulance, 'findById')
    .mockResolvedValue(ambulance);

  await expect(
    ambulanceService.getAmbulance(ambulanceId, null)
  ).rejects.toMatchObject({ statusCode: 404 });
});
  describe('searchNearbyAmbulances', () => {
    test('searches active ready available ambulances', async () => {
      const aggregate = jest.spyOn(Ambulance, 'aggregate')
        .mockResolvedValue([{ items: [], count: [] }]);

      const result = await ambulanceService.searchNearbyAmbulances({
        latitude: 18.5204,
        longitude: 73.8567,
        radiusKm: 10,
        category: 'BLS'
      });

      const pipeline = aggregate.mock.calls[0][0];

      expect(pipeline[0].$match).toMatchObject({
        isActive: true,
        operationalStatus: 'READY',
        availabilityStatus: 'AVAILABLE',
        category: 'BLS'
      });

      expect(result.items).toEqual([]);
      expect(result.total).toBe(0);
    });
  });

  describe('updateAmbulance', () => {
    test('rejects an invalid ambulance ID', async () => {
      await expect(
        ambulanceService.updateAmbulance(
          'invalid-id', admin, { category: 'ALS' }
        )
      ).rejects.toMatchObject({ statusCode: 400 });
    });

    test('returns 404 for a missing ambulance', async () => {
      jest.spyOn(Ambulance, 'findById').mockResolvedValue(null);

      await expect(
        ambulanceService.updateAmbulance(
          ambulanceId, admin, { category: 'ALS' }
        )
      ).rejects.toMatchObject({ statusCode: 404 });
    });

    test('rejects updates by another hospital', async () => {
      jest.spyOn(Ambulance, 'findById')
        .mockResolvedValue(makeAmbulance());

      mockHospital({
        ...hospital,
        ownerUser: new mongoose.Types.ObjectId()
      });

      await expect(
        ambulanceService.updateAmbulance(
          ambulanceId, hospitalUser, { category: 'ALS' }
        )
      ).rejects.toMatchObject({ statusCode: 403 });
    });
  });


  describe('updateOperationalStatus', () => {
    test('maintenance makes an ambulance unavailable', async () => {
      const session = mockTransaction();
      const ambulance = makeAmbulance();

      jest.spyOn(Ambulance, 'findById').mockReturnValue({
        session: jest.fn().mockResolvedValue(ambulance)
      });

      jest.spyOn(Booking, 'exists').mockReturnValue({
        session: jest.fn().mockResolvedValue(null)
      });

      await ambulanceService.updateOperationalStatus(
        ambulanceId, admin, 'MAINTENANCE'
      );

      expect(ambulance.operationalStatus).toBe('MAINTENANCE');
      expect(ambulance.availabilityStatus).toBe('UNAVAILABLE');
      expect(ambulance.save).toHaveBeenCalledWith({ session });
      expect(session.endSession).toHaveBeenCalled();
    });

    test('blocks status changes during active bookings', async () => {
      mockTransaction();
      const ambulance = makeAmbulance();

      jest.spyOn(Ambulance, 'findById').mockReturnValue({
        session: jest.fn().mockResolvedValue(ambulance)
      });

      jest.spyOn(Booking, 'exists').mockReturnValue({
        session: jest.fn().mockResolvedValue({
          _id: new mongoose.Types.ObjectId()
        })
      });

      await expect(
        ambulanceService.updateOperationalStatus(
          ambulanceId, admin, 'MAINTENANCE'
        )
      ).rejects.toMatchObject({ statusCode: 409 });

      expect(ambulance.save).not.toHaveBeenCalled();
    });
  });

  describe('updateAvailability', () => {
    test('rejects manual reservation', async () => {
      await expect(
        ambulanceService.updateAvailability(
          ambulanceId, admin, 'RESERVED'
        )
      ).rejects.toMatchObject({ statusCode: 409 });
    });

    test('rejects availability changes by an unassigned driver', async () => {
      mockTransaction();

      jest.spyOn(Ambulance, 'findById').mockReturnValue({
        session: jest.fn().mockResolvedValue(
          makeAmbulance({ assignedDriver: driverId })
        )
      });

      jest.spyOn(Driver, 'findOne').mockReturnValue({
        session: jest.fn().mockResolvedValue({
          _id: new mongoose.Types.ObjectId()
        })
      });

      await expect(
        ambulanceService.updateAvailability(
          ambulanceId,
          { _id: new mongoose.Types.ObjectId(), role: 'DRIVER' },
          'UNAVAILABLE'
        )
      ).rejects.toMatchObject({ statusCode: 403 });
    });
  });

  describe('activateAmbulance', () => {
    test('activates an eligible ambulance safely', async () => {
      const session = mockTransaction();
      const ambulance = makeAmbulance({
        isActive: false,
        availabilityStatus: 'UNAVAILABLE'
      });

      jest.spyOn(Ambulance, 'findById').mockReturnValue({
        session: jest.fn().mockResolvedValue(ambulance)
      });

      jest.spyOn(Hospital, 'findById').mockReturnValue({
        select: jest.fn().mockReturnValue({
          session: jest.fn().mockResolvedValue(hospital)
        })
      });

      jest.spyOn(Booking, 'exists').mockReturnValue({
        session: jest.fn().mockResolvedValue(null)
      });

      await ambulanceService.activateAmbulance(ambulanceId, admin);

      expect(ambulance.isActive).toBe(true);
      expect(ambulance.availabilityStatus).toBe('UNAVAILABLE');
      expect(ambulance.save).toHaveBeenCalledWith({ session });
    });
  });

  describe('deactivateAmbulance', () => {
    test('deactivates an ambulance and makes it unavailable', async () => {
      const session = mockTransaction();
      const ambulance = makeAmbulance();

      jest.spyOn(Ambulance, 'findById').mockReturnValue({
        session: jest.fn().mockResolvedValue(ambulance)
      });

      jest.spyOn(Booking, 'exists').mockReturnValue({
        session: jest.fn().mockResolvedValue(null)
      });

      await ambulanceService.deactivateAmbulance(ambulanceId, admin);

      expect(ambulance.isActive).toBe(false);
      expect(ambulance.availabilityStatus).toBe('UNAVAILABLE');
      expect(ambulance.save).toHaveBeenCalledWith({ session });
    });

    test('blocks deactivation during an active booking', async () => {
      mockTransaction();
      const ambulance = makeAmbulance();

      jest.spyOn(Ambulance, 'findById').mockReturnValue({
        session: jest.fn().mockResolvedValue(ambulance)
      });

      jest.spyOn(Booking, 'exists').mockReturnValue({
        session: jest.fn().mockResolvedValue({
          _id: new mongoose.Types.ObjectId()
        })
      });

      await expect(
        ambulanceService.deactivateAmbulance(ambulanceId, admin)
      ).rejects.toMatchObject({ statusCode: 409 });

      expect(ambulance.save).not.toHaveBeenCalled();
    });
  });


  describe('deleteAmbulance', () => {
    test('rejects permanent deletion by hospital users', async () => {
      await expect(
        ambulanceService.deleteAmbulance(ambulanceId, hospitalUser)
      ).rejects.toMatchObject({ statusCode: 403 });
    });

    test('blocks permanent deletion of an active ambulance', async () => {
      mockTransaction();

      jest.spyOn(Ambulance, 'findById').mockReturnValue({
        session: jest.fn().mockResolvedValue(makeAmbulance())
      });

      await expect(
        ambulanceService.deleteAmbulance(ambulanceId, admin)
      ).rejects.toMatchObject({ statusCode: 409 });
    });

    test('blocks deletion when booking history exists', async () => {
      mockTransaction();

      const ambulance = makeAmbulance({
        isActive: false,
        availabilityStatus: 'UNAVAILABLE'
      });

      jest.spyOn(Ambulance, 'findById').mockReturnValue({
        session: jest.fn().mockResolvedValue(ambulance)
      });

      jest.spyOn(Booking, 'exists').mockReturnValue({
        session: jest.fn().mockResolvedValue({
          _id: new mongoose.Types.ObjectId()
        })
      });

      await expect(
        ambulanceService.deleteAmbulance(ambulanceId, admin)
      ).rejects.toMatchObject({ statusCode: 409 });
     });
  });
});
});

describe('Ambulance Vehicle Specifications and Search', () => {
  const specifications = {
    vehicleModel: 'Traveller',
    manufacturer: 'Force Motors',
    manufacturingYear: 2024,
    seatingCapacity: 5
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  test('registers an ambulance with vehicle specifications', async () => {
    mockHospital();

    const create = jest.spyOn(Ambulance, 'create')
      .mockImplementation(async (fields) => new Ambulance(fields));

    const result = await ambulanceService.registerAmbulance(admin, {
      ...input,
      ...specifications
    });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining(specifications)
    );

    expect(result).toMatchObject(specifications);
  });

  test('returns vehicle specifications in ambulance details', async () => {
    const ambulance = makeAmbulance(specifications);

    jest.spyOn(Ambulance, 'findById')
      .mockResolvedValue(ambulance);

    const result = await ambulanceService.getAmbulance(
      ambulanceId,
      admin
    );

    expect(result).toMatchObject(specifications);
  });

  test('updates vehicle specifications', async () => {
    const session = mockTransaction();
    const ambulance = makeAmbulance();

    jest.spyOn(Ambulance, 'findById')
      .mockResolvedValueOnce(ambulance)
      .mockReturnValueOnce({
        session: jest.fn().mockResolvedValue(ambulance)
      });

    jest.spyOn(Booking, 'exists').mockReturnValue({
      session: jest.fn().mockResolvedValue(null)
    });

    const result = await ambulanceService.updateAmbulance(
      ambulanceId,
      admin,
      specifications
    );

    expect(ambulance).toMatchObject(specifications);
    expect(result).toMatchObject(specifications);
    expect(ambulance.save).toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalled();
  });

    test('supports registration number search for administrators', async () => {
    const populate = jest.fn().mockResolvedValue([]);
    const limit = jest.fn().mockReturnValue({ populate });
    const skip = jest.fn().mockReturnValue({ limit });
    const sort = jest.fn().mockReturnValue({ skip });

    const find = jest.spyOn(Ambulance, 'find')
      .mockReturnValue({ sort });

    jest.spyOn(Ambulance, 'countDocuments')
      .mockResolvedValue(0);

    await ambulanceService.listAmbulances(admin, {
      registrationNumber: 'MH12'
    });

    expect(find).toHaveBeenCalledWith(
      expect.objectContaining({
        registrationNumber: {
          $regex: 'MH12',
          $options: 'i'
        }
      })
    );

    const searchFilter = find.mock.calls[0][0].registrationNumber;
    const filter = new RegExp(searchFilter.$regex, searchFilter.$options);

    expect(filter.test('MH12AB1234')).toBe(true);
    expect(filter.test('mh12ab1234')).toBe(true);
    expect(filter.test('MH14AB1234')).toBe(false);
  });
  test('rejects registration number search by public users', async () => {
    await expect(
      ambulanceService.listAmbulances(null, {
        registrationNumber: 'MH12'
      })
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  test('includes vehicle specifications in nearby search results', async () => {
    const aggregate = jest.spyOn(Ambulance, 'aggregate')
      .mockResolvedValue([{
        items: [{
          _id: ambulanceId,
          category: 'BLS',
          ...specifications,
          facilities: ['OXYGEN'],
          distanceKm: 3.2,
          operationalStatus: 'READY',
          availabilityStatus: 'AVAILABLE',
          hospital: {
            _id: hospitalId,
            name: 'Test Hospital'
          }
        }],
        count: [{ total: 1 }]
      }]);

    const result = await ambulanceService.searchNearbyAmbulances({
      latitude: 18.5204,
      longitude: 73.8567,
      radiusKm: 10
    });

    const pipeline = aggregate.mock.calls[0][0];

    expect(pipeline).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          $project: expect.objectContaining({
            vehicleModel: 1,
            manufacturer: 1,
            manufacturingYear: 1,
            seatingCapacity: 1
          })
        })
      ])
    );

    expect(result.items[0]).toMatchObject(specifications);
    expect(result.items[0].registrationNumber).toBeUndefined();
  });
    });
