import feedbackService from '../services/feedbackService.js';
import ApiResponse from '../utils/ApiResponse.js';

export const create = async (request, response) => response.status(201).json(new ApiResponse({ feedback: await feedbackService.createFeedback(request.user, request.body) }, 'Feedback submitted'));
export const mine = async (request, response) => response.json(new ApiResponse({ items: await feedbackService.listFeedback(request.user) }));

export default { create, mine };
