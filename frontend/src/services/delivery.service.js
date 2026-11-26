import api from './api.js';

function requireResponse(condition, message) {
  if (!condition) throw new Error(message);
}

export const deliveryService = {
  async list(params, signal) {
    const { data } = await api.get('/dashboard/deliveries', { params, signal });
    requireResponse(
      data && Array.isArray(data.deliveries) && data.pagination &&
        ['page', 'pageSize', 'total', 'totalPages'].every((key) => Number.isFinite(data.pagination[key])),
      'The deliveries API returned an unexpected response. Check that the frontend and backend versions match.',
    );
    return data;
  },
  async details(id, signal) {
    const { data } = await api.get(`/dashboard/deliveries/${encodeURIComponent(id)}`, { signal });
    requireResponse(
      data?.delivery && Array.isArray(data.attempts),
      'The delivery details API returned an unexpected response. Check that the frontend and backend versions match.',
    );
    return data;
  },
  async stats(signal) {
    const { data } = await api.get('/dashboard/deliveries/stats', { signal });
    requireResponse(data?.stats && typeof data.stats === 'object', 'The delivery summary API returned an unexpected response.');
    return data.stats;
  },
  async eventTypes(signal) {
    const { data } = await api.get('/dashboard/deliveries/types', { signal });
    requireResponse(Array.isArray(data?.types), 'The delivery event types API returned an unexpected response.');
    return data.types;
  },
  async replay(id) {
    const { data } = await api.post(`/deliveries/${encodeURIComponent(id)}/replay`);
    return data;
  },
};
