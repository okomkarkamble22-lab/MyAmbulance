import api from './api.js';

export const listHospitals = (params = {}) => api.get('/hospitals', { params });
export const getHospital = (hospitalId) => api.get(`/hospitals/${hospitalId}`);
export const updateHospital = (hospitalId, payload) => api.patch(`/hospitals/${hospitalId}`, payload);
export const approveHospital = (hospitalId, approvalStatus) => api.patch(`/hospitals/${hospitalId}/approval`, { approvalStatus });

export default { listHospitals, getHospital, updateHospital, approveHospital };
