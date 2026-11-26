import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar.jsx';
import Topbar from './Topbar.jsx';

export default function DashboardLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  const refresh = () => {
    setRefreshing(true);
    setRefreshKey((key) => key + 1);
    window.setTimeout(() => setRefreshing(false), 650);
  };

  return (
    <div className="app-shell">
      <Sidebar collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} mobileOpen={mobileOpen} onNavigate={() => setMobileOpen(false)} />
      <div className={`main-shell ${collapsed ? 'main-shell-collapsed' : ''}`}>
        <Topbar onRefresh={refresh} refreshing={refreshing} onMenu={() => setMobileOpen(true)} />
        <main className="page-content"><Outlet context={{ refreshKey }} /></main>
      </div>
    </div>
  );
}
