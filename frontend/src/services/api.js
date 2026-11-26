import axios from 'axios';

export const TOKEN_KEY = 'eventflow.session-token';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || 'http://localhost:5000/api',
  headers: { 'Content-Type': 'application/json' },
  timeout: 15000,
});

api.interceptors.request.use((config) => {
  const token = sessionStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401 && sessionStorage.getItem(TOKEN_KEY)) {
      sessionStorage.removeItem(TOKEN_KEY);
      window.dispatchEvent(new Event('eventflow:unauthorized'));
    }
    return Promise.reject(error);
  },
);

export const getApiError = (error) =>
  error.response?.data?.error || error.message || 'Something went wrong. Please try again.';

export default api;
