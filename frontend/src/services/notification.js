import api from './api.js';

export const listNotifications = (params = {}) => api.get('/notifications', { params });
export const markNotificationRead = (notificationId) => api.patch(`/notifications/${notificationId}/read`);
export default { listNotifications, markNotificationRead };
