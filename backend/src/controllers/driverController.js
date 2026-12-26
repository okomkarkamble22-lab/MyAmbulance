import driverService from '../services/driverService.js';
import ApiResponse from '../utils/ApiResponse.js';

export const getProfile = async (request, response) => response.json(new ApiResponse({ driver: await driverService.getDriverProfile(request.user) }));
export const updateProfile = async (request, response) => response.json(new ApiResponse({ driver: await driverService.updateDriverProfile(request.user, request.body) }, 'Driver profile updated'));

export default { getProfile, updateProfile };
