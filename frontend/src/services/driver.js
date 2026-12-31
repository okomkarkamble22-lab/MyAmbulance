import api from './api.js';

export const getDriverProfile = () => api.get('/drivers/me');
export const updateDriverProfile = (payload) => api.patch('/drivers/me', payload);
export const listAssignableDrivers = () => api.get('/drivers/assignable');
export const recordLocation = (payload) => api.post('/tracking/location', payload);

export default { getDriverProfile, updateDriverProfile, listAssignableDrivers, recordLocation };
