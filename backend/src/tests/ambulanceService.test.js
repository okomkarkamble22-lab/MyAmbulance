
import { jest } from '@jest/globals';

// Create mock functions before importing the service.
const mockAmbulanceFindOne = jest.fn();
const mockAmbulanceCreate = jest.fn();
const mockAmbulanceFind = jest.fn();
const mockAmbulanceFindOneAndUpdate = jest.fn();
const mockAmbulanceCountDocuments = jest.fn();
const mockUserFindOne = jest.fn();

// Mock Ambulance model using Jest ES module mocking.
jest.unstable_mockModule('../models/Ambulance.js', () => ({
  default: {
    findOne: mockAmbulanceFindOne,
    create: mockAmbulanceCreate,
    find: mockAmbulanceFind,
    countDocuments: mockAmbulanceCountDocuments,
    findOneAndUpdate: mockAmbulanceFindOneAndUpdate
  },
  AMBULANCE_STATUSES: {
    AVAILABLE: 'AVAILABLE',
    BOOKED: 'BOOKED',
    ON_TRIP: 'ON_TRIP',
    MAINTENANCE: 'MAINTENANCE'
  }
}));

// Mock User model.
jest.unstable_mockModule('../models/User.js', () => ({
  default: {
    findOne: mockUserFindOne
  },
  USER_ROLES: {
    DRIVER: 'DRIVER'
  }
}));

// Import mocked models and service after registering mocks.
const { AMBULANCE_STATUSES } =
  await import('../models/Ambulance.js');

const { USER_ROLES } =
  await import('../models/User.js');

const { default: ambulanceService } =
  await import('../services/ambulanceService.js');

describe('Ambulance Service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockAmbulanceCountDocuments.mockResolvedValue(0);
  });

  describe('registerAmbulance', () => {
    test('should register an ambulance successfully', async () => {
      mockAmbulanceFindOne.mockResolvedValue(null);

      const ambulanceData = {
        vehicleNumber: 'mh12ab1234',
        category: 'BLS'
      };

      const savedAmbulance = {
        ...ambulanceData,
        vehicleNumber: 'MH12AB1234',
        status: AMBULANCE_STATUSES.AVAILABLE
      };

      mockAmbulanceCreate.mockResolvedValue(savedAmbulance);

      const result = await ambulanceService.registerAmbulance(ambulanceData);

      expect(mockAmbulanceFindOne).toHaveBeenCalledWith({
        vehicleNumber: 'MH12AB1234'
      });

      expect(mockAmbulanceCreate).toHaveBeenCalledWith({
        vehicleNumber: 'MH12AB1234',
        category: 'BLS'
      });

      expect(result).toEqual(savedAmbulance);
    });

    test('should allow administrator to select initial status', async () => {
      mockAmbulanceFindOne.mockResolvedValue(null);

      const ambulanceData = {
        vehicleNumber: 'MH12AB1234',
        category: 'BLS',
        status: AMBULANCE_STATUSES.MAINTENANCE
      };

      mockAmbulanceCreate.mockResolvedValue(ambulanceData);

      await ambulanceService.registerAmbulance(ambulanceData);

      expect(mockAmbulanceCreate).toHaveBeenCalledWith(ambulanceData);
    });

    test('should reject duplicate vehicle numbers', async () => {
      mockAmbulanceFindOne.mockResolvedValue({
        vehicleNumber: 'MH12AB1234'
      });

      await expect(
        ambulanceService.registerAmbulance({
          vehicleNumber: 'MH12AB1234',
          category: 'BLS'
        })
      ).rejects.toMatchObject({
        statusCode: 409
      });

      expect(mockAmbulanceCreate).not.toHaveBeenCalled();
    });

    test('should not allow isActive during registration', async () => {
      mockAmbulanceFindOne.mockResolvedValue(null);
      mockAmbulanceCreate.mockResolvedValue({});

      await ambulanceService.registerAmbulance({
        vehicleNumber: 'MH12AB1234',
        category: 'BLS',
        isActive: false
      });

      expect(mockAmbulanceCreate).toHaveBeenCalledWith({
        vehicleNumber: 'MH12AB1234',
        category: 'BLS'
      });
    });

    test('should reject an invalid driver ID', async () => {
      mockAmbulanceFindOne.mockResolvedValue(null);

      await expect(
        ambulanceService.registerAmbulance({
          vehicleNumber: 'MH12AB1234',
          category: 'BLS',
          driver: 'invalid-driver-id'
        })
      ).rejects.toMatchObject({
        statusCode: 400
      });

      expect(mockAmbulanceCreate).not.toHaveBeenCalled();
    });

    test('should reject a driver who does not exist or is inactive', async () => {
      mockAmbulanceFindOne.mockResolvedValue(null);
      mockUserFindOne.mockResolvedValue(null);

      const driverId = '507f1f77bcf86cd799439011';

      await expect(
        ambulanceService.registerAmbulance({
          vehicleNumber: 'MH12AB1234',
          category: 'BLS',
          driver: driverId
        })
      ).rejects.toMatchObject({
        statusCode: 404
      });

      expect(mockUserFindOne).toHaveBeenCalledWith({
        _id: driverId,
        role: USER_ROLES.DRIVER,
        isActive: true
      });
    });
  });

  describe('getAllAmbulances', () => {
    test('should return paginated ambulances with default settings', async () => {
      const ambulances = [
        { vehicleNumber: 'MH12AB1234' }
      ];

      const limit = jest.fn().mockResolvedValue(ambulances);
      const skip = jest.fn().mockReturnValue({ limit });
      const sort = jest.fn().mockReturnValue({ skip });
      const populate = jest.fn().mockReturnValue({ sort });

      mockAmbulanceFind.mockReturnValue({ populate });
      mockAmbulanceCountDocuments.mockResolvedValue(25);

      const result = await ambulanceService.getAllAmbulances();

      expect(mockAmbulanceFind).toHaveBeenCalledWith({
        isActive: true
      });

      expect(populate).toHaveBeenCalledWith(
        'driver',
        'name email phone'
      );

      expect(sort).toHaveBeenCalledWith({ createdAt: -1 });
      expect(skip).toHaveBeenCalledWith(0);
      expect(limit).toHaveBeenCalledWith(10);

      expect(mockAmbulanceCountDocuments).toHaveBeenCalledWith({
        isActive: true
      });

      expect(result.ambulances).toEqual(ambulances);
      expect(result.pagination).toEqual({
        page: 1,
        limit: 10,
        total: 25,
        totalPages: 3
      });
    });

    test('should apply filters, pagination and sorting', async () => {
      const limit = jest.fn().mockResolvedValue([]);
      const skip = jest.fn().mockReturnValue({ limit });
      const sort = jest.fn().mockReturnValue({ skip });
      const populate = jest.fn().mockReturnValue({ sort });

      mockAmbulanceFind.mockReturnValue({ populate });
      mockAmbulanceCountDocuments.mockResolvedValue(0);

      await ambulanceService.getAllAmbulances({
        category: 'BLS',
        status: 'AVAILABLE',
        hospital: '507f1f77bcf86cd799439011',
        page: 2,
        limit: 5,
        sortBy: 'vehicleNumber',
        sortOrder: 'asc'
      });

      expect(mockAmbulanceFind).toHaveBeenCalledWith({
        isActive: true,
        category: 'BLS',
        status: 'AVAILABLE',
        hospital: '507f1f77bcf86cd799439011'
      });

      expect(sort).toHaveBeenCalledWith({
        vehicleNumber: 1
      });

      expect(skip).toHaveBeenCalledWith(5);
      expect(limit).toHaveBeenCalledWith(5);
    });
  });

  describe('getAmbulanceById', () => {
    test('should reject an invalid ambulance ID', async () => {
      await expect(
        ambulanceService.getAmbulanceById('invalid-id')
      ).rejects.toMatchObject({
        statusCode: 400
      });
    });

    test('should return an active ambulance', async () => {
      const ambulance = {
        _id: '507f1f77bcf86cd799439011',
        vehicleNumber: 'MH12AB1234',
        isActive: true
      };

      mockAmbulanceFindOne.mockResolvedValue(ambulance);

      const result = await ambulanceService.getAmbulanceById(ambulance._id);

      expect(mockAmbulanceFindOne).toHaveBeenCalledWith({
        _id: ambulance._id,
        isActive: true
      });

      expect(result).toEqual(ambulance);
    });

    test('should return 404 when ambulance is not found', async () => {
      mockAmbulanceFindOne.mockResolvedValue(null);

      await expect(
        ambulanceService.getAmbulanceById('507f1f77bcf86cd799439011')
      ).rejects.toMatchObject({
        statusCode: 404
      });
    });
  });

  describe('getAvailableAmbulances', () => {
    test('should retrieve only active available ambulances', async () => {
      const ambulances = [
        { vehicleNumber: 'MH12AB1234' }
      ];

      const sort = jest.fn().mockResolvedValue(ambulances);

      mockAmbulanceFind.mockReturnValue({ sort });

      const result = await ambulanceService.getAvailableAmbulances();

      expect(mockAmbulanceFind).toHaveBeenCalledWith({
        isActive: true,
        status: AMBULANCE_STATUSES.AVAILABLE
      });

      expect(sort).toHaveBeenCalledWith({ createdAt: -1 });
      expect(result).toEqual(ambulances);
    });

    test('should apply category and hospital filters', async () => {
      const sort = jest.fn().mockResolvedValue([]);

      mockAmbulanceFind.mockReturnValue({ sort });

      await ambulanceService.getAvailableAmbulances({
        category: 'BLS',
        hospital: '507f1f77bcf86cd799439011'
      });

      expect(mockAmbulanceFind).toHaveBeenCalledWith({
        isActive: true,
        status: AMBULANCE_STATUSES.AVAILABLE,
        category: 'BLS',
        hospital: '507f1f77bcf86cd799439011'
      });
    });

    test('should filter ambulances by location without an arbitrary radius', async () => {
      mockAmbulanceFind.mockResolvedValue([]);

      await ambulanceService.getAvailableAmbulances({
        longitude: 73.8567,
        latitude: 18.5204
      });

      expect(mockAmbulanceFind).toHaveBeenCalledWith({
        isActive: true,
        status: AMBULANCE_STATUSES.AVAILABLE,
        location: {
          $near: {
            $geometry: {
              type: 'Point',
              coordinates: [73.8567, 18.5204]
            }
          }
        }
      });
    });

    test('should use custom maximum distance', async () => {
      mockAmbulanceFind.mockResolvedValue([]);

      await ambulanceService.getAvailableAmbulances({
        longitude: 73.8567,
        latitude: 18.5204,
        maxDistance: 5000
      });

      expect(mockAmbulanceFind).toHaveBeenCalledWith(
        expect.objectContaining({
          location: {
            $near: {
              $geometry: {
                type: 'Point',
                coordinates: [73.8567, 18.5204]
              },
              $maxDistance: 5000
            }
          }
        })
      );
    });

    test('should reject only longitude', async () => {
      await expect(
        ambulanceService.getAvailableAmbulances({
          longitude: 73.8567
        })
      ).rejects.toMatchObject({
        statusCode: 400
      });

      expect(mockAmbulanceFind).not.toHaveBeenCalled();
    });

    test('should reject invalid coordinates', async () => {
      await expect(
        ambulanceService.getAvailableAmbulances({
          longitude: 181,
          latitude: 18.5204
        })
      ).rejects.toMatchObject({
        statusCode: 400
      });

      expect(mockAmbulanceFind).not.toHaveBeenCalled();
    });

    test('should reject non-positive maxDistance', async () => {
      await expect(
        ambulanceService.getAvailableAmbulances({
          longitude: 73.8567,
          latitude: 18.5204,
          maxDistance: 0
        })
      ).rejects.toMatchObject({
        statusCode: 400
      });

      expect(mockAmbulanceFind).not.toHaveBeenCalled();
    });
  });

  describe('updateAmbulance', () => {
    test('should update ambulance information successfully', async () => {
      const updatedAmbulance = {
        vehicleNumber: 'MH12XY5678',
        category: 'ALS'
      };

      const populate = jest.fn().mockResolvedValue(updatedAmbulance);

      mockAmbulanceFindOneAndUpdate.mockReturnValue({ populate });

      const result = await ambulanceService.updateAmbulance(
        '507f1f77bcf86cd799439011',
        {
          vehicleNumber: 'MH12XY5678',
          category: 'ALS'
        }
      );

      expect(mockAmbulanceFindOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: '507f1f77bcf86cd799439011',
          isActive: true
        },
        {
          vehicleNumber: 'MH12XY5678',
          category: 'ALS'
        },
        { new: true, runValidators: true }
      );

      expect(populate).toHaveBeenCalledWith(
        'driver',
        'name email phone'
      );

      expect(result).toEqual(updatedAmbulance);
    });

    test('should reject an invalid ambulance ID', async () => {
      await expect(
        ambulanceService.updateAmbulance('invalid-id', {
          category: 'ALS'
        })
      ).rejects.toMatchObject({
        statusCode: 400
      });
    });

    test('should reject an empty update', async () => {
      await expect(
        ambulanceService.updateAmbulance(
          '507f1f77bcf86cd799439011',
          {}
        )
      ).rejects.toMatchObject({
        statusCode: 400
      });
    });

    test('should reject duplicate vehicle numbers', async () => {
      mockAmbulanceFindOne.mockResolvedValue({
        vehicleNumber: 'MH12XY5678'
      });

      await expect(
        ambulanceService.updateAmbulance(
          '507f1f77bcf86cd799439011',
          {
            vehicleNumber: 'MH12XY5678'
          }
        )
      ).rejects.toMatchObject({
        statusCode: 409
      });
    });

    test('should not allow isActive to be updated directly', async () => {
      const updatedAmbulance = {
        category: 'ALS'
      };

      const populate = jest.fn().mockResolvedValue(updatedAmbulance);

      mockAmbulanceFindOneAndUpdate.mockReturnValue({ populate });

      await ambulanceService.updateAmbulance(
        '507f1f77bcf86cd799439011',
        {
          category: 'ALS',
          isActive: false
        }
      );

      expect(mockAmbulanceFindOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: '507f1f77bcf86cd799439011',
          isActive: true
        },
        {
          category: 'ALS'
        },
        { new: true, runValidators: true }
      );
    });

    test('should return 404 when ambulance does not exist', async () => {
      const populate = jest.fn().mockResolvedValue(null);

      mockAmbulanceFindOneAndUpdate.mockReturnValue({ populate });

      await expect(
        ambulanceService.updateAmbulance(
          '507f1f77bcf86cd799439011',
          { category: 'ALS' }
        )
      ).rejects.toMatchObject({
        statusCode: 404
      });
    });
  });

  describe('updateAmbulanceStatus', () => {
    test('should update ambulance status successfully', async () => {
      const ambulance = {
        vehicleNumber: 'MH12AB1234',
        status: AMBULANCE_STATUSES.ON_TRIP
      };

      mockAmbulanceFindOneAndUpdate.mockResolvedValue(ambulance);

      const result = await ambulanceService.updateAmbulanceStatus(
        '507f1f77bcf86cd799439011',
        AMBULANCE_STATUSES.ON_TRIP
      );

      expect(mockAmbulanceFindOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: '507f1f77bcf86cd799439011',
          isActive: true
        },
        { status: AMBULANCE_STATUSES.ON_TRIP },
        { new: true, runValidators: true }
      );

      expect(result).toEqual(ambulance);
    });

    test('should reject an invalid status', async () => {
      await expect(
        ambulanceService.updateAmbulanceStatus(
          '507f1f77bcf86cd799439011',
          'INVALID'
        )
      ).rejects.toMatchObject({
        statusCode: 400
      });

      expect(mockAmbulanceFindOneAndUpdate).not.toHaveBeenCalled();
    });

    test('should return 404 when ambulance does not exist', async () => {
      mockAmbulanceFindOneAndUpdate.mockResolvedValue(null);

      await expect(
        ambulanceService.updateAmbulanceStatus(
          '507f1f77bcf86cd799439011',
          AMBULANCE_STATUSES.ON_TRIP
        )
      ).rejects.toMatchObject({
        statusCode: 404
      });
    });
  });

  describe('deactivateAmbulance', () => {
    test('should deactivate an ambulance successfully', async () => {
      const ambulance = {
        vehicleNumber: 'MH12AB1234',
        isActive: false,
        status: AMBULANCE_STATUSES.MAINTENANCE
      };

      mockAmbulanceFindOneAndUpdate.mockResolvedValue(ambulance);

      const result = await ambulanceService.deactivateAmbulance(
        '507f1f77bcf86cd799439011'
      );

      expect(mockAmbulanceFindOneAndUpdate).toHaveBeenCalledWith(
        {
          _id: '507f1f77bcf86cd799439011',
          isActive: true
        },
        {
          isActive: false,
          status: AMBULANCE_STATUSES.MAINTENANCE
        },
        { new: true }
      );

      expect(result).toEqual(ambulance);
    });

    test('should reject an invalid ambulance ID', async () => {
      await expect(
        ambulanceService.deactivateAmbulance('invalid-id')
      ).rejects.toMatchObject({
        statusCode: 400
      });
    });

    test('should return 404 when ambulance is already deactivated', async () => {
      mockAmbulanceFindOneAndUpdate.mockResolvedValue(null);

      await expect(
        ambulanceService.deactivateAmbulance(
          '507f1f77bcf86cd799439011'
        )
      ).rejects.toMatchObject({
        statusCode: 404
      });
    });
  });
});
