import adminService from '../services/adminService.js';
import ApiResponse from '../utils/ApiResponse.js';

export const overview = async (request, response) => response.json(new ApiResponse({ overview: await adminService.getOverview() }));
export const users = async (request, response) => response.json(new ApiResponse(await adminService.listUsers(request.query)));
export const drivers = async (request, response) => response.json(new ApiResponse({ items: await adminService.listDrivers() }));
export const verifyDriver = async (request, response) => response.json(new ApiResponse({ driver: await adminService.updateDriverVerification(request.params.driverId, request.body) }, 'Driver verification updated'));
export const updateUserStatus = async (request, response) => response.json(new ApiResponse({ user: await adminService.updateUserStatus(request.params.userId, request.body) }, 'User status updated'));

export default { overview, users, drivers, verifyDriver, updateUserStatus };
