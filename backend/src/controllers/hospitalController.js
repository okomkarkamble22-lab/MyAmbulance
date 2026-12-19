import hospitalService from '../services/hospitalService.js';
import ApiResponse from '../utils/ApiResponse.js';

export const createHospital = async (request, response) => {
  const hospital = await hospitalService.registerHospital(request.user, request.body);
  return response.status(201).json(new ApiResponse({ hospital }, 'Hospital registered and pending review'));
};

export const listHospitals = async (request, response) => {
  const result = await hospitalService.listHospitals(request.user, request.query);
  return response.json(new ApiResponse(result, 'Hospitals retrieved'));
};

export const getHospital = async (request, response) => {
  const hospital = await hospitalService.getHospital(request.params.hospitalId, request.user);
  return response.json(new ApiResponse({ hospital }, 'Hospital retrieved'));
};

export const updateHospital = async (request, response) => {
  const hospital = await hospitalService.updateHospital(request.params.hospitalId, request.user, request.body);
  return response.json(new ApiResponse({ hospital }, 'Hospital updated'));
};

export const updateHospitalApproval = async (request, response) => {
  const hospital = await hospitalService.updateHospitalApproval(request.params.hospitalId, request.body.approvalStatus);
  return response.json(new ApiResponse({ hospital }, 'Hospital approval updated'));
};

export default { createHospital, listHospitals, getHospital, updateHospital, updateHospitalApproval };
