import api from './api.js';

export const eventService = {
  async list(params, signal) {
    const { data } = await api.get('/dashboard/events', { params, signal });
    return data;
  },
  async types(signal) {
    const { data } = await api.get('/dashboard/events/types', { signal });
    return data.types;
  },
  async details(eventId, signal) {
    const { data } = await api.get(`/dashboard/events/${encodeURIComponent(eventId)}`, { signal });
    return data;
  },
};
