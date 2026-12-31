
import mongoose from 'mongoose';
import Ambulance from '../models/Ambulance.js';
import Hospital from '../models/Hospital.js';
import Driver from '../models/Driver.js';
import Booking from '../models/Booking.js';
import Location from '../models/Location.js';
import User, { USER_ROLES } from '../models/User.js';
import ApiError from '../utils/ApiError.js';

import {
  ACTIVE_BOOKING_STATUSES,
  AMBULANCE_OPERATIONAL_STATUS,
  AMBULANCE_OPERATIONAL_TRANSITIONS,
  AMBULANCE_AVAILABILITY_STATUS,
  AMBULANCE_AVAILABILITY_TRANSITIONS,
  HOSPITAL_APPROVAL_STATUS,
  DRIVER_EMPLOYMENT_STATUS,
  DRIVER_LICENCE_STATUS
} from '../utils/constants.js';

// Shared helpers

const idOf = (value) => value?._id ?? value;

const sameId = (first, second) =>
  first != null &&
  second != null &&
  String(idOf(first)) === String(idOf(second));

const isAdmin = (user) =>
  user?.role === USER_ROLES.ADMIN;

const isManager = (user) =>
  isAdmin(user) || user?.role === USER_ROLES.HOSPITAL;

const validateId = (id) => {
  if (!mongoose.isValidObjectId(id)) {
    throw new ApiError(400, 'Invalid ambulance or related record ID');
  }
};

const loadHospital = async (hospitalId, session = null) => {
  validateId(hospitalId);

  let query = Hospital.findById(hospitalId).select('+ownerUser');

  if (session) query = query.session(session);

  const hospital = await query;

  if (!hospital) {
    throw new ApiError(404, 'Hospital not found');
  }

  return hospital;
};

const assertManagerAccess = async (user, hospitalId, session = null) => {
  if (!isManager(user)) {
    throw new ApiError(403, 'Insufficient permissions');
  }

  if (isAdmin(user)) return;

  const hospital = await loadHospital(hospitalId, session);

  if (!sameId(hospital.ownerUser, user._id ?? user.id)) {
    throw new ApiError(403, 'You cannot manage another hospital fleet');
  }
};

const loadAmbulance = async (ambulanceId, session = null) => {
  validateId(ambulanceId);

  let query = Ambulance.findById(ambulanceId);

  if (session) query = query.session(session);

  const ambulance = await query;

  if (!ambulance) {
    throw new ApiError(404, 'Ambulance not found');
  }

  return ambulance;
};

const assertNoActiveBooking = async (ambulanceId, session = null) => {
  let query = Booking.exists({
    ambulance: ambulanceId,
    status: { $in: ACTIVE_BOOKING_STATUSES }
  });

  if (session) query = query.session(session);

  const booking = await query;

  if (booking) {
    throw new ApiError(409, 'Ambulance has an active booking');
  }
};

const transactionUnavailable = (error) =>
  error?.code === 20 ||
  /transaction numbers are only allowed/i.test(error?.message ?? '');

const withTransaction = async (work) => {
  const session = await mongoose.startSession();

  try {
    let result;

    await session.withTransaction(async () => {
      result = await work(session);
    });

    return result;
  } catch (error) {
    if (transactionUnavailable(error)) {
      throw new ApiError(
        503,
        'This operation requires MongoDB replica set transaction support'
      );
    }

    if (error?.code === 11000) {
      throw new ApiError(
        409,
        'Duplicate registration or conflicting driver assignment'
      );
    }

    throw error;
  } finally {
    await session.endSession();
  }
};

// Response projections

const toHospitalResponse = (hospital) => {
  if (!hospital?.name) return undefined;

  return {
    id: String(hospital._id),
    name: hospital.name,
    address: hospital.address,
    city: hospital.city,
    latitude: hospital.latitude,
    longitude: hospital.longitude
  };
};

const toAmbulanceResponse = (ambulance, management = false) => {
  const result = {
    id: String(ambulance._id),
    hospitalId: String(idOf(ambulance.hospital)),
    category: ambulance.category,
    vehicleModel: ambulance.vehicleModel,
    manufacturer: ambulance.manufacturer,
    manufacturingYear: ambulance.manufacturingYear,
    seatingCapacity: ambulance.seatingCapacity,
    facilities: ambulance.facilities ?? [],
    description: ambulance.description,
    operationalStatus: ambulance.operationalStatus,
    availabilityStatus: ambulance.availabilityStatus,
    hospital: toHospitalResponse(ambulance.hospital)
  };

  if (management) {
    result.registrationNumber = ambulance.registrationNumber;
    result.isActive = ambulance.isActive;
        result.assignedDriverId = ambulance.assignedDriver
      ? String(idOf(ambulance.assignedDriver))
      : null;

    result.assignedDriver = ambulance.assignedDriver?.displayName
      ? {
          displayName: ambulance.assignedDriver.displayName,
          experienceYears: ambulance.assignedDriver.experienceYears,
          employmentStatus: ambulance.assignedDriver.employmentStatus
        }
      : null;
    result.createdAt = ambulance.createdAt;
    result.updatedAt = ambulance.updatedAt;
  }

  return result;
};

// Driver eligibility

const assertDriverEligible = async (driverId, session) => {
  validateId(driverId);

  const driver = await Driver.findById(driverId)
    .select('+user +licenceVerificationStatus')
    .session(session);

  if (
    !driver ||
    driver.employmentStatus !== DRIVER_EMPLOYMENT_STATUS.ACTIVE ||
    driver.licenceVerificationStatus !== DRIVER_LICENCE_STATUS.VERIFIED
  ) {
    throw new ApiError(409, 'Driver is inactive or unverified');
  }

  const account = await User.findById(driver.user)
    .select('isActive isVerified')
    .session(session);

  if (!account?.isActive || !account?.isVerified) {
    throw new ApiError(409, 'Driver account is inactive or unverified');
  }

  return driver;
};

// Ambulance registration

export const registerAmbulance = async (user, input) => {
  if (!isManager(user)) {
    throw new ApiError(403, 'Insufficient permissions');
  }

  const hospital = await loadHospital(input.hospitalId);

  if (
    !isAdmin(user) &&
    !sameId(hospital.ownerUser, user._id ?? user.id)
  ) {
    throw new ApiError(
      403,
      'You cannot register ambulances for another hospital'
    );
  }

  const fields = {
    registrationNumber: input.registrationNumber.trim().toUpperCase(),
    hospital: hospital._id,
    category: input.category,
    vehicleModel: input.vehicleModel,
    manufacturer: input.manufacturer,
    manufacturingYear: input.manufacturingYear,
    seatingCapacity: input.seatingCapacity,
    facilities: input.facilities ?? [],
    description: input.description,
    operationalStatus: AMBULANCE_OPERATIONAL_STATUS.OUT_OF_SERVICE,
    availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE,
    isActive: false
  };

  if (!input.assignedDriver) {
    try {
      const ambulance = await Ambulance.create(fields);
      return toAmbulanceResponse(ambulance, true);
    } catch (error) {
      if (error?.code === 11000) {
        throw new ApiError(409, 'Registration number already exists');
      }

      throw error;
    }
  }

  return withTransaction(async (session) => {
    const driver = await assertDriverEligible(
      input.assignedDriver,
      session
    );

    if (driver.assignedAmbulance) {
      throw new ApiError(409, 'Driver already has an assigned ambulance');
    }

    const ambulance = new Ambulance({
      ...fields,
      assignedDriver: driver._id
    });

    await ambulance.save({ session });

    const updatedDriver = await Driver.findOneAndUpdate(
      {
        _id: driver._id,
        employmentStatus: DRIVER_EMPLOYMENT_STATUS.ACTIVE,
        licenceVerificationStatus: DRIVER_LICENCE_STATUS.VERIFIED,
        assignedAmbulance: null
      },
      {
        $set: { assignedAmbulance: ambulance._id }
      },
      {
        session,
        runValidators: true,
        returnDocument: 'after'
      }
    );

    if (!updatedDriver) {
      throw new ApiError(409, 'Driver assignment conflict');
    }

    return toAmbulanceResponse(ambulance, true);
  });
};
// Public discovery criteria

const publicCriteria = async () => {
  const [hospitalIds, eligibleDrivers] = await Promise.all([
    Hospital.distinct('_id', {
      isActive: true,
      approvalStatus: HOSPITAL_APPROVAL_STATUS.APPROVED
    }),

    Driver.aggregate([
      {
        $match: {
          employmentStatus: DRIVER_EMPLOYMENT_STATUS.ACTIVE,
          licenceVerificationStatus: DRIVER_LICENCE_STATUS.VERIFIED,
          assignedAmbulance: {
            $exists: true,
            $ne: null
          }
        }
      },
      {
        $lookup: {
          from: User.collection.name,
          localField: 'user',
          foreignField: '_id',
          as: 'account'
        }
      },
      {
        $match: {
          'account.isActive': true,
          'account.isVerified': true
        }
      },
      {
        $project: {
          _id: 1,
          assignedAmbulance: 1
        }
      }
    ])
  ]);

  return {
    isActive: true,
    operationalStatus: AMBULANCE_OPERATIONAL_STATUS.READY,
    availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE,
    hospital: { $in: hospitalIds },
    $or: eligibleDrivers.length
      ? eligibleDrivers.map((driver) => ({
          _id: driver.assignedAmbulance,
          assignedDriver: driver._id
        }))
      : [{ _id: { $in: [] } }]
  };
};

// Pagination

const getPagination = (filters = {}) => ({
  page: Math.max(1, Number(filters.page) || 1),
  limit: Math.min(100, Math.max(1, Number(filters.limit) || 20))
});

const escapeRegex = (value) =>
  String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Ambulance listing

export const listAmbulances = async (user, filters = {}) => {
  const management = isManager(user);
  const { page, limit } = getPagination(filters);

  let criteria = {};

  if (management) {
    if (!isAdmin(user)) {
      const hospitalIds = await Hospital.distinct('_id', {
        ownerUser: user._id ?? user.id
      });

      criteria.hospital = { $in: hospitalIds };

      if (filters.hospitalId) {
        if (!hospitalIds.some((id) => sameId(id, filters.hospitalId))) {
          throw new ApiError(403, 'Cannot access another hospital fleet');
        }

        criteria.hospital = filters.hospitalId;
      }
    } else if (filters.hospitalId) {
      criteria.hospital = filters.hospitalId;
    }

    if (filters.isActive !== undefined) {
      criteria.isActive =
        filters.isActive === true || filters.isActive === 'true';
    }

    if (filters.operationalStatus) {
      criteria.operationalStatus = filters.operationalStatus;
    }

    if (filters.availabilityStatus) {
      criteria.availabilityStatus = filters.availabilityStatus;
    }

    if (filters.registrationNumber) {
      criteria.registrationNumber = {
        $regex: escapeRegex(filters.registrationNumber),
        $options: 'i'
      };
    }
  } else {
    if (
      filters.isActive !== undefined ||
      filters.operationalStatus !== undefined ||
      filters.availabilityStatus !== undefined ||
      filters.registrationNumber !== undefined
    ) {
      throw new ApiError(403, 'Private inventory filters are restricted');
    }

    criteria = await publicCriteria();

    if (filters.hospitalId) {
      criteria.hospital.$in = criteria.hospital.$in.filter(
        (id) => sameId(id, filters.hospitalId)
      );
    }
  }

  if (filters.category) {
    criteria.category = filters.category;
  }

  if (filters.facility) {
    criteria.facilities = {
      $all: Array.isArray(filters.facility)
        ? filters.facility
        : [filters.facility]
    };
  }

  const [ambulances, total] = await Promise.all([
    Ambulance.find(criteria)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
                  .populate([
        {
          path: 'hospital',
          select: 'name address city latitude longitude'
        },
        {
          path: 'assignedDriver',
          select: 'displayName experienceYears employmentStatus'
        }
      ]),

    Ambulance.countDocuments(criteria)
  ]);

  return {
    items: ambulances.map((ambulance) =>
      toAmbulanceResponse(ambulance, management)
    ),
    page,
    limit,
    total
  };
};

// Ambulance details

export const getAmbulance = async (ambulanceId, user) => {
  const ambulance = await loadAmbulance(ambulanceId);

  if (isManager(user)) {
    await assertManagerAccess(user, ambulance.hospital);

    await ambulance.populate(
      'hospital',
      'name address city latitude longitude'
    );

    return toAmbulanceResponse(ambulance, true);
  }

  const criteria = await publicCriteria();

  const eligibleHospital = criteria.hospital.$in.some(
  (id) => sameId(id, ambulance.hospital)
);

const eligibleAssignment = criteria.$or.some(
  (assignment) =>
    sameId(assignment._id, ambulance._id) &&
    sameId(assignment.assignedDriver, ambulance.assignedDriver)
);

if (
  !ambulance.isActive ||
  ambulance.operationalStatus !== AMBULANCE_OPERATIONAL_STATUS.READY ||
  ambulance.availabilityStatus !== AMBULANCE_AVAILABILITY_STATUS.AVAILABLE ||
  !eligibleHospital ||
  !eligibleAssignment
) {
  throw new ApiError(404, 'Ambulance not found');
}

  await ambulance.populate(
    'hospital',
    'name address city latitude longitude'
  );

  return toAmbulanceResponse(ambulance);
};
// Ambulance editing and assignment
export const updateAmbulance = async (
  ambulanceId,
  user,
  input
) => {
  const ambulance = await loadAmbulance(ambulanceId);

  await assertManagerAccess(user, ambulance.hospital);

  const hospitalChanged =
    input.hospitalId !== undefined &&
    !sameId(input.hospitalId, ambulance.hospital);

  const driverChanged =
    input.assignedDriver !== undefined &&
    !(
      sameId(input.assignedDriver, ambulance.assignedDriver) ||
      (!input.assignedDriver && !ambulance.assignedDriver)
    );

  if (hospitalChanged && !isAdmin(user)) {
    throw new ApiError(
      403,
      'Only administrators can transfer ambulances between hospitals'
    );
  }

  const applyFields = (record) => {
    const allowedFields = [
      'registrationNumber',
      'category',
      'facilities',
      'description',
      'vehicleModel',
      'manufacturer',
      'manufacturingYear',
      'seatingCapacity'
    ];

    for (const field of allowedFields) {
      if (input[field] !== undefined) {
        record[field] = input[field];
      }
    }
  };

  return withTransaction(async (session) => {
    const record = await Ambulance.findById(ambulanceId)
      .session(session);

    if (!record) {
      throw new ApiError(404, 'Ambulance not found');
    }

    await assertManagerAccess(user, record.hospital);

    const activeBooking = await Booking.exists({
      ambulance: record._id,
      status: { $in: ACTIVE_BOOKING_STATUSES }
    }).session(session);

    if (activeBooking) {
      throw new ApiError(
        409,
        'Cannot edit an ambulance with an active booking'
      );
    }

    applyFields(record);

    if (hospitalChanged) {
      const hospital = await loadHospital(input.hospitalId);

      record.hospital = hospital._id;
      record.availabilityStatus =
        AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE;
    }

    if (driverChanged) {
      let newDriver = null;

      if (input.assignedDriver) {
        newDriver = await assertDriverEligible(
          input.assignedDriver,
          session
        );

        if (
          newDriver.assignedAmbulance &&
          !sameId(newDriver.assignedAmbulance, record._id)
        ) {
          throw new ApiError(
            409,
            'Driver already has an assigned ambulance'
          );
        }
      }

      if (record.assignedDriver) {
        await Driver.updateOne(
          {
            _id: record.assignedDriver,
            assignedAmbulance: record._id
          },
          {
            $unset: { assignedAmbulance: 1 }
          },
          { session }
        );
      }

      if (newDriver) {
        const assigned = await Driver.findOneAndUpdate(
          {
            _id: newDriver._id,
            employmentStatus: DRIVER_EMPLOYMENT_STATUS.ACTIVE,
            licenceVerificationStatus:
              DRIVER_LICENCE_STATUS.VERIFIED,
            $or: [
              { assignedAmbulance: null },
              { assignedAmbulance: record._id }
            ]
          },
          {
            $set: { assignedAmbulance: record._id }
          },
          {
            session,
            runValidators: true,
            returnDocument: 'after'
          }
        );

        if (!assigned) {
          throw new ApiError(409, 'Driver assignment conflict');
        }

        record.assignedDriver = newDriver._id;
      } else {
        record.assignedDriver = undefined;
      }

      record.availabilityStatus =
        AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE;
    }

    await record.save({ session });

    return toAmbulanceResponse(record, true);
  });
};
// Ambulance eligibility

// Ambulance eligibility

const assertAvailabilityEligibility = async (ambulance, session) => {
  if (
    !ambulance.isActive ||
    ambulance.operationalStatus !==
      AMBULANCE_OPERATIONAL_STATUS.READY
  ) {
    throw new ApiError(409, 'Ambulance must be active and ready');
  }

  const hospital = await loadHospital(ambulance.hospital, session);

  if (
    !hospital.isActive ||
    hospital.approvalStatus !== HOSPITAL_APPROVAL_STATUS.APPROVED
  ) {
    throw new ApiError(409, 'Hospital must be active and approved');
  }

  if (!ambulance.assignedDriver) {
    throw new ApiError(409, 'Ambulance requires an assigned driver');
  }

  const driver = await assertDriverEligible(
    ambulance.assignedDriver,
    session
  );

  if (!sameId(driver.assignedAmbulance, ambulance._id)) {
    throw new ApiError(409, 'Driver assignment is inconsistent');
  }
};

// Operational status update

export const updateOperationalStatus = async (
  ambulanceId,
  user,
  operationalStatus
) => {
  return withTransaction(async (session) => {
    const ambulance = await loadAmbulance(ambulanceId, session);

    await assertManagerAccess(user, ambulance.hospital, session);

    if (ambulance.operationalStatus === operationalStatus) {
      return toAmbulanceResponse(ambulance, true);
    }

    const allowed =
      AMBULANCE_OPERATIONAL_TRANSITIONS[
        ambulance.operationalStatus
      ] ?? [];

    if (!allowed.includes(operationalStatus)) {
      throw new ApiError(409, 'Invalid operational status transition');
    }

    await assertNoActiveBooking(ambulance._id, session);

    ambulance.operationalStatus = operationalStatus;

    if (operationalStatus !== AMBULANCE_OPERATIONAL_STATUS.READY) {
      ambulance.availabilityStatus =
        AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE;
    }

    await ambulance.save({ session });

    return toAmbulanceResponse(ambulance, true);
  });
};

// Availability update

export const updateAvailability = async (
  ambulanceId,
  user,
  availabilityStatus
) => {
  if (
    availabilityStatus === AMBULANCE_AVAILABILITY_STATUS.RESERVED
  ) {
    throw new ApiError(
      409,
      'Reserved availability is controlled by bookings'
    );
  }

  return withTransaction(async (session) => {
    const ambulance = await loadAmbulance(ambulanceId, session);

    if (user?.role === USER_ROLES.DRIVER) {
      const driver = await Driver.findOne({
        user: user._id ?? user.id
      }).session(session);

      if (
        !driver ||
        !sameId(driver._id, ambulance.assignedDriver)
      ) {
        throw new ApiError(
          403,
          'You cannot update an unassigned ambulance'
        );
      }
    } else {
      await assertManagerAccess(user, ambulance.hospital, session);
    }

    await assertNoActiveBooking(ambulance._id, session);

    if (ambulance.availabilityStatus !== availabilityStatus) {
      const allowed =
        AMBULANCE_AVAILABILITY_TRANSITIONS[
          ambulance.availabilityStatus
        ] ?? [];

      if (!allowed.includes(availabilityStatus)) {
        throw new ApiError(409, 'Invalid availability transition');
      }
    }

    if (
      availabilityStatus === AMBULANCE_AVAILABILITY_STATUS.AVAILABLE
    ) {
      await assertAvailabilityEligibility(ambulance, session);
    }

    ambulance.availabilityStatus = availabilityStatus;

    await ambulance.save({ session });

    return toAmbulanceResponse(ambulance, isManager(user));
  });
};

// Ambulance activation

export const activateAmbulance = async (ambulanceId, user) => {
  return withTransaction(async (session) => {
    const ambulance = await loadAmbulance(ambulanceId, session);

    await assertManagerAccess(user, ambulance.hospital, session);

    const hospital = await loadHospital(ambulance.hospital, session);

    if (
      !hospital.isActive ||
      hospital.approvalStatus !== HOSPITAL_APPROVAL_STATUS.APPROVED
    ) {
      throw new ApiError(409, 'Hospital must be active and approved');
    }

    if (ambulance.isActive) {
      return toAmbulanceResponse(ambulance, true);
    }

    await assertNoActiveBooking(ambulance._id, session);

    ambulance.isActive = true;
    ambulance.availabilityStatus =
      AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE;

    await ambulance.save({ session });

    return toAmbulanceResponse(ambulance, true);
  });
};

// Ambulance deactivation

export const deactivateAmbulance = async (ambulanceId, user) => {
  return withTransaction(async (session) => {
    const ambulance = await loadAmbulance(ambulanceId, session);

    await assertManagerAccess(user, ambulance.hospital, session);

    await assertNoActiveBooking(ambulance._id, session);

    ambulance.isActive = false;
    ambulance.availabilityStatus =
      AMBULANCE_AVAILABILITY_STATUS.UNAVAILABLE;

    await ambulance.save({ session });

    return toAmbulanceResponse(ambulance, true);
  });
};


// Nearby ambulance discovery

const LOCATION_FRESHNESS_SECONDS = 300;

export const searchNearbyAmbulances = async (filters = {}) => {
  const { page, limit } = getPagination(filters);

  const latitude = Number(filters.latitude);
  const longitude = Number(filters.longitude);
  const radiusKm = Number(filters.radiusKm ?? 25);

  const criteria = {
    isActive: true,
    operationalStatus: AMBULANCE_OPERATIONAL_STATUS.READY,
    availabilityStatus: AMBULANCE_AVAILABILITY_STATUS.AVAILABLE,
    assignedDriver: { $exists: true, $ne: null }
  };

  if (filters.category) {
    criteria.category = filters.category;
  }

  if (filters.hospitalId) {
    validateId(filters.hospitalId);
    criteria.hospital = new mongoose.Types.ObjectId(filters.hospitalId);
  }

  if (filters.facility) {
    criteria.facilities = {
      $all: Array.isArray(filters.facility)
        ? filters.facility
        : [filters.facility]
    };
  }

  const freshnessCutoff = new Date(
    Date.now() - LOCATION_FRESHNESS_SECONDS * 1000
  );

  const radians = Math.PI / 180;

  const pipeline = [
    { $match: criteria },

    {
      $lookup: {
        from: 'hospitals',
        localField: 'hospital',
        foreignField: '_id',
        as: 'hospital'
      }
    },

    { $unwind: '$hospital' },

    {
      $match: {
        'hospital.isActive': true,
        'hospital.approvalStatus': HOSPITAL_APPROVAL_STATUS.APPROVED
      }
    },

    {
      $lookup: {
        from: 'drivers',
        localField: 'assignedDriver',
        foreignField: '_id',
        as: 'driver'
      }
    },

    { $unwind: '$driver' },

    {
      $match: {
        'driver.employmentStatus': DRIVER_EMPLOYMENT_STATUS.ACTIVE,
        'driver.licenceVerificationStatus': DRIVER_LICENCE_STATUS.VERIFIED,
        $expr: {
          $eq: ['$driver.assignedAmbulance', '$_id']
        }
      }
    },

    {
      $lookup: {
        from: 'users',
        localField: 'driver.user',
        foreignField: '_id',
        as: 'driverAccount'
      }
    },

    { $unwind: '$driverAccount' },

    {
      $match: {
        'driverAccount.isActive': true,
        'driverAccount.isVerified': true
      }
    },

    {
      $lookup: {
        from: 'locations',
        let: { ambulanceId: '$_id', driverId: '$assignedDriver' },
        pipeline: [
          {
            $match: {
              recordedAt: { $gte: freshnessCutoff },
              $expr: {
                $and: [
                  { $eq: ['$ambulance', '$$ambulanceId'] },
                  { $eq: ['$driver', '$$driverId'] }
                ]
              }
            }
          },
          { $sort: { recordedAt: -1, _id: -1 } },
          { $limit: 1 }
        ],
        as: 'latestLocation'
      }
    },

    {
      $unwind: {
        path: '$latestLocation',
        preserveNullAndEmptyArrays: true
      }
    },

    {
      $addFields: {
        searchLatitude: {
          $ifNull: [
            { $arrayElemAt: ['$latestLocation.location.coordinates', 1] },
            '$hospital.latitude'
          ]
        },
        searchLongitude: {
          $ifNull: [
            { $arrayElemAt: ['$latestLocation.location.coordinates', 0] },
            '$hospital.longitude'
          ]
        }
      }
    },

    {
      $addFields: {
        distanceCosine: {
          $add: [
            {
              $multiply: [
                Math.sin(latitude * radians),
                {
                  $sin: {
                    $multiply: ['$searchLatitude', radians]
                  }
                }
              ]
            },
            {
              $multiply: [
                Math.cos(latitude * radians),
                {
                  $cos: {
                    $multiply: ['$searchLatitude', radians]
                  }
                },
                {
                  $cos: {
                    $multiply: [
                      { $subtract: ['$searchLongitude', longitude] },
                      radians
                    ]
                  }
                }
              ]
            }
          ]
        }
      }
    },

    {
      $addFields: {
        distanceKm: {
          $multiply: [
            6371,
            {
              $acos: {
                $min: [
                  1,
                  { $max: [-1, '$distanceCosine'] }
                ]
              }
            }
          ]
        }
      }
    },

    {
      $match: {
        distanceKm: { $lte: radiusKm }
      }
    },

    {
      $project: {
        category: 1,
        vehicleModel: 1,
        manufacturer: 1,
        manufacturingYear: 1,
        seatingCapacity: 1,
        facilities: 1,
        description: 1,
        operationalStatus: 1,
        availabilityStatus: 1,
        distanceKm: 1,
        location: '$latestLocation.location',
        locationRecordedAt: '$latestLocation.recordedAt',
        demoLocation: { $eq: ['$latestLocation.source', 'DEMO'] },
        'hospital._id': 1,
        'hospital.name': 1,
        'hospital.address': 1,
        'hospital.city': 1,
        'hospital.latitude': 1,
        'hospital.longitude': 1
      }
    },

    { $sort: { distanceKm: 1, _id: 1 } },

    {
      $facet: {
        items: [
          { $skip: (page - 1) * limit },
          { $limit: limit }
        ],
        count: [
          { $count: 'total' }
        ]
      }
    }
  ];

  const [result] = await Ambulance.aggregate(pipeline);

  return {
    items: (result?.items ?? []).map((ambulance) => ({
      ...toAmbulanceResponse(ambulance),
      location: ambulance.location ?? null,
      locationRecordedAt: ambulance.locationRecordedAt ?? null,
      demoLocation: ambulance.demoLocation === true,
      distanceKm: Number(ambulance.distanceKm.toFixed(1))
    })),
    page,
    limit,
    total: result?.count?.[0]?.total ?? 0,
    locationFreshnessSeconds: LOCATION_FRESHNESS_SECONDS
  };
};

// Permanent ambulance deletion

export const deleteAmbulance = async (ambulanceId, user) => {
  if (!isAdmin(user)) {
    throw new ApiError(
      403,
      'Only administrators can permanently delete ambulances'
    );
  }

  validateId(ambulanceId);

  return withTransaction(async (session) => {
    const ambulance = await Ambulance.findById(ambulanceId)
      .session(session);

    if (!ambulance) {
      throw new ApiError(404, 'Ambulance not found');
    }

    if (ambulance.isActive) {
      throw new ApiError(
        409,
        'Deactivate the ambulance before permanent deletion'
      );
    }

    const bookingHistory = await Booking.exists({
      $or: [
        { ambulance: ambulance._id },
        { 'dispatch.currentAmbulance': ambulance._id },
        { 'dispatch.history.ambulance': ambulance._id }
      ]
    }).session(session);

    if (bookingHistory) {
      throw new ApiError(
        409,
        'Cannot delete an ambulance with booking history'
      );
    }

    const driverAssignment = await Driver.exists({
      assignedAmbulance: ambulance._id
    }).session(session);

    if (ambulance.assignedDriver || driverAssignment) {
      throw new ApiError(
        409,
        'Remove the driver assignment before deletion'
      );
    }

    const locationHistory = await Location.exists({
      ambulance: ambulance._id
    }).session(session);

    if (locationHistory) {
      throw new ApiError(
        409,
        'Cannot delete an ambulance with location history'
      );
    }

    const result = await Ambulance.deleteOne(
      {
        _id: ambulance._id,
        isActive: false,
        assignedDriver: null
      },
      { session }
    );

    if (result.deletedCount !== 1) {
      throw new ApiError(409, 'Ambulance deletion conflict');
    }

    return {
      id: String(ambulance._id),
      deleted: true
    };
  });
};

// Service exports
export const getAvailableAmbulances = async (filters = {}) => {
  const hasLongitude = filters.longitude !== undefined;
  const hasLatitude = filters.latitude !== undefined;

  if (hasLongitude !== hasLatitude) {
    throw new ApiError(
      400,
      'Longitude and latitude must be provided together'
    );
  }

  if (filters.maxDistance !== undefined && !hasLongitude) {
    throw new ApiError(400, 'Coordinates are required with maxDistance');
  }

  const options = {
    category: filters.category,
    hospitalId: filters.hospital,
    limit: 100
  };

  if (hasLongitude) {
    const result = await searchNearbyAmbulances({
      ...options,
      latitude: filters.latitude,
      longitude: filters.longitude,
      radiusKm: filters.maxDistance !== undefined
        ? Number(filters.maxDistance) / 1000
        : Math.PI * 6371
    });

    return result.items;
  }

  const result = await listAmbulances(null, options);
  return result.items;
};

export const getAmbulanceById = getAmbulance;

export const getAllAmbulances = async (filters = {}) =>
  listAmbulances({ role: USER_ROLES.ADMIN }, filters);

export const updateAmbulanceStatus = updateOperationalStatus;
export default {
  registerAmbulance,
  listAmbulances,
  getAmbulance,
  searchNearbyAmbulances,
  updateAmbulance,
  updateOperationalStatus,
  updateAvailability,
  activateAmbulance,
  deactivateAmbulance,
  deleteAmbulance,
  getAvailableAmbulances,
  getAmbulanceById,
  getAllAmbulances,
  updateAmbulanceStatus
};