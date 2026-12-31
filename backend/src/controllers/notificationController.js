import notificationService from '../services/notificationService.js';
import ApiResponse from '../utils/ApiResponse.js';

export const list = async (request, response) => response.json(new ApiResponse(await notificationService.listNotifications(request.user, request.query)));
export const read = async (request, response) => response.json(new ApiResponse({ notification: await notificationService.markRead(request.user, request.params.notificationId) }, 'Notification marked read'));

export default { list, read };
