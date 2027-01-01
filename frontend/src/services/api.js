// Configures the shared Axios client for backend API communication.
import axios from 'axios';
import environment from '../config/environment.js';

const api = axios.create({
  baseURL: environment.apiBaseUrl,
  // Keep authentication strictly per-tab via sessionStorage Bearer tokens so
  // logging in as a Driver in another tab never overwrites a User tab's session.
  withCredentials: false,
  // Serialize array query params as repeated keys (facility=A&facility=B) so
  // Express Validator checkExact accepts multi-select filters.
  paramsSerializer: { indexes: null }
});

api.interceptors.request.use((config) => {
  const token = window.sessionStorage.getItem('myambulance_session_token');
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (!error.response) {
      error.userMessage = 'Network error. Check that the MyAmbulance server is running.';
    } else if (error.response.status === 401) {
      error.userMessage = 'Your session has expired. Please sign in again.';
    } else {
      error.userMessage = error.response.data?.message || 'The request could not be completed.';
    }
    return Promise.reject(error);
  }
);

export default api;
