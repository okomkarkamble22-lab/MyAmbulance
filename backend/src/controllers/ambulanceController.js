import ambulanceService from '../services/ambulanceService.js';
import ApiResponse from '../utils/ApiResponse.js';

export const createAmbulance = async (request, response) => {
  const ambulance = await ambulanceService.registerAmbulance(request.user, request.body);
  return response.status(201).json(new ApiResponse({ ambulance }, 'Ambulance registered as inactive and unavailable'));
};

export const listAmbulances = async (request, response) => {
  const result = await ambulanceService.listAmbulances(request.user, request.query);
  return response.json(new ApiResponse(result, 'Ambulances retrieved'));
};

export const searchNearbyAmbulances = async (request, response) => {
  const result = await ambulanceService.searchNearbyAmbulances({
    ...request.query,
    radiusKm: request.query.radiusKm || 25
  });
  return response.json(new ApiResponse(result, 'Nearby ambulances retrieved'));
};

export const getAvailableAmbulances = async (request, response) => {
  const result = await ambulanceService.getAvailableAmbulances(request.query);
  return response.json(new ApiResponse(result, 'Available ambulances retrieved'));
};

export const getAmbulance = async (request, response) => {
  const ambulance = await ambulanceService.getAmbulance(request.params.ambulanceId, request.user);
  return response.json(new ApiResponse({ ambulance }, 'Ambulance retrieved'));
};

export const updateAmbulance = async (request, response) => {
  const ambulance = await ambulanceService.updateAmbulance(request.params.ambulanceId, request.user, request.body);
  return response.json(new ApiResponse({ ambulance }, 'Ambulance updated'));
};

export const updateOperationalStatus = async (request, response) => {
  const ambulance = await ambulanceService.updateOperationalStatus(request.params.ambulanceId, request.user, request.body.operationalStatus);
  return response.json(new ApiResponse({ ambulance }, 'Ambulance operational status updated'));
};

export const updateAvailability = async (request, response) => {
  const ambulance = await ambulanceService.updateAvailability(request.params.ambulanceId, request.user, request.body.availabilityStatus);
  return response.json(new ApiResponse({ ambulance }, 'Ambulance availability updated'));
};

export const deactivateAmbulance = async (request, response) => {
  const ambulance = await ambulanceService.deactivateAmbulance(request.params.ambulanceId, request.user);
  return response.json(new ApiResponse({ ambulance }, 'Ambulance deactivated'));
};
export const activateAmbulance = async (request, response) => {
  const ambulance = await ambulanceService.activateAmbulance(
    request.params.ambulanceId,
    request.user
  );

  return response.json(
    new ApiResponse({ ambulance }, 'Ambulance activated')
  );
};

export const deleteAmbulance = async (request, response) => {
  const result = await ambulanceService.deleteAmbulance(
    request.params.ambulanceId,
    request.user
  );

  return response.json(
    new ApiResponse(result, 'Ambulance permanently deleted')
  );
};
export default {
  createAmbulance,
  listAmbulances,
  searchNearbyAmbulances,
  getAvailableAmbulances,
  getAmbulance,
  updateAmbulance,
  updateOperationalStatus,
  updateAvailability,
  activateAmbulance,
  deactivateAmbulance,
  deleteAmbulance
};
