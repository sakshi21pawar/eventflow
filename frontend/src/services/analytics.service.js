import api from './api.js';

export const analyticsService = {
  async get(params, signal) {
    const { data } = await api.get('/dashboard/analytics', { params, signal });
    return data;
  },
};
