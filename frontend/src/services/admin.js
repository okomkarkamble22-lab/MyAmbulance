import api from './api.js';

export const getAdminOverview = () => api.get('/admin/overview');
export const listAdminUsers = (params = {}) => api.get('/admin/users', { params });
export const listAdminDrivers = (params = {}) => api.get('/admin/drivers', { params });
export const updateDriverVerification = (driverId, payload) => api.patch(`/admin/drivers/${driverId}/verification`, payload);
export const updateUserStatus = (userId, payload) => api.patch(`/admin/users/${userId}/status`, payload);

export default { getAdminOverview, listAdminUsers, listAdminDrivers, updateDriverVerification, updateUserStatus };
