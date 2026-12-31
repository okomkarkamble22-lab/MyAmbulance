import api from './api.js';

export const submitFeedback = (payload) => api.post('/feedback', payload);
export default { submitFeedback };
