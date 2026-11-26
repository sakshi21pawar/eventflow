const configuredApiUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

const getHealthUrl = () => {
  const url = new URL(configuredApiUrl, window.location.origin);
  url.pathname = `${url.pathname.replace(/\/api\/?$/, '').replace(/\/$/, '')}/health`;
  url.search = '';
  url.hash = '';
  return url;
};

export const systemService = {
  async health(signal) {
    const response = await fetch(getHealthUrl(), { signal, cache: 'no-store' });
    let data = null;
    try { data = await response.json(); } catch { /* Non-JSON health responses still report their HTTP state. */ }
    if (!response.ok) throw new Error(`Health check returned HTTP ${response.status}.`);
    return data;
  },
};
