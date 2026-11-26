import api, { TOKEN_KEY } from './api.js';

export const authService = {
  async login(email, password) {
    const { data } = await api.post('/auth/login', { email, password });
    sessionStorage.setItem(TOKEN_KEY, data.token);
    return data.user;
  },
  async register(name, email, password) {
    await api.post('/auth/register', { name, email, password });
    return this.login(email, password);
  },
  logout() {
    sessionStorage.removeItem(TOKEN_KEY);
  },
};
