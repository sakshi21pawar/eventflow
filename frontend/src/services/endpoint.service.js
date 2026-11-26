import api from './api.js';

export const endpointService = {
  async list(signal) {
    const { data } = await api.get('/endpoints', { signal });
    return data.endpoints;
  },
  async details(id, signal) {
    const { data } = await api.get(`/endpoints/${encodeURIComponent(id)}`, { signal });
    return data.endpoint;
  },
  async create(values) {
    const { data } = await api.post('/endpoints', values);
    return data;
  },
  async update(id, values) {
    const { data } = await api.put(`/endpoints/${encodeURIComponent(id)}`, values);
    return data.endpoint;
  },
  async remove(id) {
    const { data } = await api.delete(`/endpoints/${encodeURIComponent(id)}`);
    return data;
  },
};
