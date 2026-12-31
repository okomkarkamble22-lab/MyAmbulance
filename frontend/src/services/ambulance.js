
import api from './api.js';

export const searchAmbulances = (params) =>
  api.get('/ambulances/search', { params });

export const listAmbulances = (params = {}) =>
  api.get('/ambulances', { params });

export const getAmbulance = (ambulanceId) =>
  api.get(`/ambulances/${ambulanceId}`);

export const createAmbulance = (payload) =>
  api.post('/ambulances', payload);

export const updateAmbulance = (ambulanceId, payload) =>
  api.patch(`/ambulances/${ambulanceId}`, payload);

export const updateAmbulanceAvailability = (ambulanceId, availabilityStatus) =>
  api.patch(`/ambulances/${ambulanceId}/availability`, { availabilityStatus });

export const updateAmbulanceStatus = (ambulanceId, operationalStatus) =>
  api.patch(`/ambulances/${ambulanceId}/status`, { operationalStatus });

export const activateAmbulance = (ambulanceId) =>
  api.patch(`/ambulances/${ambulanceId}/activate`);

export const deactivateAmbulance = (ambulanceId) =>
  api.delete(`/ambulances/${ambulanceId}`);

export const deleteAmbulance = (ambulanceId) =>
  api.delete(`/ambulances/${ambulanceId}/permanent`);

export default {
  searchAmbulances,
  listAmbulances,
  getAmbulance,
  createAmbulance,
  updateAmbulance,
  updateAmbulanceAvailability,
  updateAmbulanceStatus,
  activateAmbulance,
  deactivateAmbulance,
  deleteAmbulance
};
