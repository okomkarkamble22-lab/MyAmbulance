
import mongoose from 'mongoose';
import Ambulance, { AMBULANCE_STATUSES } from '../models/Ambulance.js';
import User, { USER_ROLES } from '../models/User.js';
import ApiError from '../utils/ApiError.js';

// Fields allowed during ambulance registration.
const CREATE_ALLOWED_FIELDS = [
  'vehicleNumber',
  'category',
  'hospital',
  'driver',
  'facilities',
  'location',
  'status'
];

// Fields allowed during ambulance updates.
const UPDATE_ALLOWED_FIELDS = [
  'vehicleNumber',
  'category',
  'hospital',
  'driver',
  'facilities',
  'location'
];

// Register a new ambulance.
const registerAmbulance = async (ambulanceData) => {
  const safeAmbulanceData = {};

  // Copy only permitted fields.
  for (const field of CREATE_ALLOWED_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(ambulanceData, field)) {
      safeAmbulanceData[field] = ambulanceData[field];
    }
  }

  // Normalize vehicle number.
  safeAmbulanceData.vehicleNumber =
    safeAmbulanceData.vehicleNumber.trim().toUpperCase();

  // Check for duplicate vehicle number.
  const existingAmbulance = await Ambulance.findOne({
    vehicleNumber: safeAmbulanceData.vehicleNumber
  });

  if (existingAmbulance) {
    throw new ApiError(
      409,
      'An ambulance with this vehicle number already exists'
    );
  }

  // Validate assigned driver.
  if (safeAmbulanceData.driver) {
    await validateDriver(safeAmbulanceData.driver);
  }

  // If status is omitted, Mongoose defaults it to AVAILABLE.
  return Ambulance.create(safeAmbulanceData);
};

// Retrieve all active ambulances with optional filters.
const getAllAmbulances = async (filters = {}) => {
  const query = { isActive: true };

  if (filters.category) query.category = filters.category;
  if (filters.status) query.status = filters.status;
  if (filters.hospital) query.hospital = filters.hospital;

  return Ambulance.find(query)
    .populate('driver', 'name email phone')
    .sort({ createdAt: -1 });
};

// Retrieve only available ambulances.
// This endpoint is public, so driver information is not exposed.
const getAvailableAmbulances = async (filters = {}) => {
  const query = {
    isActive: true,
    status: AMBULANCE_STATUSES.AVAILABLE
  };

  if (filters.category) query.category = filters.category;
  if (filters.hospital) query.hospital = filters.hospital;

  return Ambulance.find(query).sort({ createdAt: -1 });
};

// Retrieve ambulance details using its ID.
// This endpoint is public, so driver information is not exposed.
const getAmbulanceById = async (ambulanceId) => {
  if (!mongoose.isValidObjectId(ambulanceId)) {
    throw new ApiError(400, 'Invalid ambulance ID');
  }

  const ambulance = await Ambulance.findOne({
    _id: ambulanceId,
    isActive: true
  });

  if (!ambulance) {
    throw new ApiError(404, 'Ambulance not found');
  }

  return ambulance;
};

// Update ambulance information with allowed fields only.
const updateAmbulance = async (ambulanceId, updateData) => {
  if (!mongoose.isValidObjectId(ambulanceId)) {
    throw new ApiError(400, 'Invalid ambulance ID');
  }

  const safeUpdateData = {};

  for (const field of UPDATE_ALLOWED_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(updateData, field)) {
      safeUpdateData[field] = updateData[field];
    }
  }

  if (Object.keys(safeUpdateData).length === 0) {
    throw new ApiError(400, 'No valid fields provided for update');
  }

  // Validate assigned driver.
  if (
    Object.prototype.hasOwnProperty.call(safeUpdateData, 'driver') &&
    safeUpdateData.driver
  ) {
    await validateDriver(safeUpdateData.driver);
  }

  // Normalize vehicle number and check duplicates.
  if (
    Object.prototype.hasOwnProperty.call(safeUpdateData, 'vehicleNumber')
  ) {
    safeUpdateData.vehicleNumber =
      safeUpdateData.vehicleNumber.trim().toUpperCase();

    const duplicate = await Ambulance.findOne({
      vehicleNumber: safeUpdateData.vehicleNumber,
      _id: { $ne: ambulanceId }
    });

    if (duplicate) {
      throw new ApiError(
        409,
        'Vehicle number already belongs to another ambulance'
      );
    }
  }

  const ambulance = await Ambulance.findOneAndUpdate(
    { _id: ambulanceId, isActive: true },
    safeUpdateData,
    { new: true, runValidators: true }
  ).populate('driver', 'name email phone');

  if (!ambulance) {
    throw new ApiError(404, 'Ambulance not found');
  }

  return ambulance;
};

// Update ambulance availability status.
const updateAmbulanceStatus = async (ambulanceId, status) => {
  if (!mongoose.isValidObjectId(ambulanceId)) {
    throw new ApiError(400, 'Invalid ambulance ID');
  }

  if (!Object.values(AMBULANCE_STATUSES).includes(status)) {
    throw new ApiError(400, 'Invalid ambulance status');
  }

  const ambulance = await Ambulance.findOneAndUpdate(
    { _id: ambulanceId, isActive: true },
    { status },
    { new: true, runValidators: true }
  );

  if (!ambulance) {
    throw new ApiError(404, 'Ambulance not found');
  }

  return ambulance;
};

// Deactivate an ambulance.
const deactivateAmbulance = async (ambulanceId) => {
  if (!mongoose.isValidObjectId(ambulanceId)) {
    throw new ApiError(400, 'Invalid ambulance ID');
  }

  const ambulance = await Ambulance.findOneAndUpdate(
    { _id: ambulanceId, isActive: true },
    {
      isActive: false,
      status: AMBULANCE_STATUSES.MAINTENANCE
    },
    { new: true }
  );

  if (!ambulance) {
    throw new ApiError(404, 'Ambulance not found or already deactivated');
  }

  return ambulance;
};

// Validate that the assigned driver exists and is active.
const validateDriver = async (driverId) => {
  if (!mongoose.isValidObjectId(driverId)) {
    throw new ApiError(400, 'Invalid driver ID');
  }

  const driver = await User.findOne({
    _id: driverId,
    role: USER_ROLES.DRIVER,
    isActive: true
  });

  if (!driver) {
    throw new ApiError(404, 'Active driver not found');
  }

  return driver;
};

export default {
  registerAmbulance,
  getAllAmbulances,
  getAvailableAmbulances,
  getAmbulanceById,
  updateAmbulance,
  updateAmbulanceStatus,
  deactivateAmbulance
};
