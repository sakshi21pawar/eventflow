import api from './api.js';

export const dashboardService = {
  async overview() {
    const { data } = await api.get('/dashboard/overview');
    return data;
  },
  async eventFlow() {
    const { data } = await api.get('/dashboard/event-flow');
    return data;
  },
};
