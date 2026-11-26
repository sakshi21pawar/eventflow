import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '../services/auth.service.js';
import { TOKEN_KEY } from '../services/api.js';
import { dashboardService } from '../services/dashboard.service.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [workspace, setWorkspace] = useState(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  const logout = () => {
    authService.logout();
    setUser(null);
    setWorkspace(null);
    navigate('/login', { replace: true });
  };

  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null);
      setWorkspace(null);
      navigate('/login', { replace: true });
    };
    window.addEventListener('eventflow:unauthorized', onUnauthorized);
    return () => window.removeEventListener('eventflow:unauthorized', onUnauthorized);
  }, [navigate]);

  useEffect(() => {
    const restore = async () => {
      if (sessionStorage.getItem(TOKEN_KEY)) {
        try {
          const flow = await dashboardService.eventFlow();
          setWorkspace(flow.workspace);
          setUser(flow.producer.user);
        } catch {
          authService.logout();
        }
      }
      setLoading(false);
    };
    restore();
  }, []);

  const login = async (email, password) => {
    const nextUser = await authService.login(email, password);
    setUser(nextUser);
    try {
      const flow = await dashboardService.eventFlow();
      setWorkspace(flow.workspace);
      if (flow.producer.user) setUser(flow.producer.user);
    } catch {
      // A successful login remains valid even if the dashboard snapshot is temporarily unavailable.
    }
    return nextUser;
  };

  const register = async (name, email, password) => {
    const nextUser = await authService.register(name, email, password);
    setUser(nextUser);
    try {
      const flow = await dashboardService.eventFlow();
      setWorkspace(flow.workspace);
      if (flow.producer.user) setUser(flow.producer.user);
    } catch {
      // Workspace details can be loaded when the overview is opened.
    }
    return nextUser;
  };

  const value = useMemo(() => ({ user, workspace, loading, login, register, logout, setWorkspace }), [user, workspace, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
