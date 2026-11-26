import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { useAuth } from './context/AuthContext.jsx';
import DashboardLayout from './components/layout/DashboardLayout.jsx';
import LoadingState from './components/common/LoadingState.jsx';
import Login from './pages/Login.jsx';
import Overview from './pages/Overview.jsx';
import EventFlow from './pages/EventFlow.jsx';
import Events from './pages/Events.jsx';
import Endpoints from './pages/Endpoints.jsx';
import Deliveries from './pages/Deliveries.jsx';
import ApiKeys from './pages/ApiKeys.jsx';
import Analytics from './pages/Analytics.jsx';
import Settings from './pages/Settings.jsx';

function ProtectedRoute() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState label="Restoring your workspace…" full />;
  return user ? <Outlet /> : <Navigate to="/login" replace />;
}

function LoginRoute() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingState label="Loading EventFlow…" full />;
  return user ? <Navigate to="/overview" replace /> : <Login />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginRoute />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<DashboardLayout />}>
          <Route index element={<Navigate to="/overview" replace />} />
          <Route path="/overview" element={<Overview />} />
          <Route path="/event-flow" element={<EventFlow />} />
          <Route path="/events" element={<Events />} />
          <Route path="/endpoints" element={<Endpoints />} />
          <Route path="/deliveries" element={<Deliveries />} />
          <Route path="/api-keys" element={<ApiKeys />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Navigate to="/overview" replace />} />
        </Route>
      </Route>
    </Routes>
  );
}
