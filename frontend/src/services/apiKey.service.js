import api from './api.js';

export const apiKeyService = {
  async list(signal) {
    const { data } = await api.get('/keys', { signal });
    return data.apiKeys;
  },
  async create(name) {
    const { data } = await api.post('/keys', { name });
    return data;
  },
  async revoke(id) {
    const { data } = await api.post(`/keys/${encodeURIComponent(id)}/revoke`);
    return data;
  },
};
