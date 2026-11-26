import { Bell, ChevronDown, Menu, RefreshCw, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';

const pageTitles = { '/overview': 'Overview', '/event-flow': 'Event flow', '/events': 'Events', '/endpoints': 'Endpoints', '/deliveries': 'Deliveries', '/api-keys': 'API Keys', '/analytics': 'Analytics', '/settings': 'Settings' };

export default function Topbar({ onRefresh, refreshing, onMenu }) {
  const { pathname } = useLocation();
  const { user, workspace, logout } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const title = pageTitles[pathname] || 'Dashboard';
  const initials = (user?.name || user?.email || 'EF').split(/[\s@]/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();

  return (
    <header className="topbar">
      <div className="topbar-heading">
        <button className="mobile-menu-button" aria-label="Open navigation" onClick={onMenu}><Menu size={19} /></button>
        <div className="breadcrumbs"><span>Workspace</span><span className="breadcrumb-separator">/</span><strong>{title}</strong></div>
        <div className="topbar-page-title">{title}</div>
      </div>
      <div className="topbar-actions">
        <div className="workspace-switcher"><span className="workspace-switcher-mark"><ShieldCheck size={14} /></span><span>{workspace?.name || 'Your workspace'}</span><ChevronDown size={14} /></div>
        <button className={`icon-button refresh-button ${refreshing ? 'is-refreshing' : ''}`} title="Refresh dashboard data" onClick={onRefresh} disabled={refreshing}><RefreshCw size={16} /></button>
        <button className="icon-button notification-button" title="Notifications"><Bell size={16} /><i /></button>
        <div className="profile-menu-wrap">
          <button className="profile-button" onClick={() => setMenuOpen((open) => !open)} aria-expanded={menuOpen}>
            <span className="profile-avatar">{initials}</span><span className="profile-name">{user?.name || user?.email?.split('@')[0] || 'Developer'}</span><ChevronDown size={14} />
          </button>
          {menuOpen && <><button className="menu-dismiss" aria-label="Close menu" onClick={() => setMenuOpen(false)} /><div className="profile-dropdown"><span className="profile-email">{user?.email}</span><button onClick={logout}>Sign out</button></div></>}
        </div>
      </div>
    </header>
  );
}
