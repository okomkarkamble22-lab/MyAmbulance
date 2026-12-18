
import ambulanceService from '../services/ambulanceService.js';
import ApiResponse from '../utils/ApiResponse.js';

const registerAmbulance = async (request, response) => {
  const ambulance = await ambulanceService.registerAmbulance(request.body);

  return response.status(201).json(
    new ApiResponse(ambulance, 'Ambulance registered successfully')
  );
};

const getAllAmbulances = async (request, response) => {
  const result = await ambulanceService.getAllAmbulances(request.query);

  const apiResponse = new ApiResponse(
    result.ambulances,
    'Ambulances retrieved successfully'
  );

  apiResponse.pagination = result.pagination;

  return response.status(200).json(apiResponse);
};

const getAvailableAmbulances = async (request, response) => {
  const ambulances = await ambulanceService.getAvailableAmbulances(request.query);

  return response.status(200).json(
    new ApiResponse(ambulances, 'Available ambulances retrieved successfully')
  );
};

const getAmbulanceById = async (request, response) => {
  const ambulance = await ambulanceService.getAmbulanceById(request.params.id);

  return response.status(200).json(
    new ApiResponse(ambulance, 'Ambulance details retrieved successfully')
  );
};

const updateAmbulance = async (request, response) => {
  const ambulance = await ambulanceService.updateAmbulance(
    request.params.id,
    request.body
  );

  return response.status(200).json(
    new ApiResponse(ambulance, 'Ambulance updated successfully')
  );
};

const updateAmbulanceStatus = async (request, response) => {
  const ambulance = await ambulanceService.updateAmbulanceStatus(
    request.params.id,
    request.body.status
  );

  return response.status(200).json(
    new ApiResponse(ambulance, 'Ambulance status updated successfully')
  );
};

const deactivateAmbulance = async (request, response) => {
  const ambulance = await ambulanceService.deactivateAmbulance(request.params.id);

  return response.status(200).json(
    new ApiResponse(ambulance, 'Ambulance deactivated successfully')
  );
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
