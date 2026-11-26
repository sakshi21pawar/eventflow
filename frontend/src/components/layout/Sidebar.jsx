import {
  Activity, ArrowLeftRight, BarChart3, Boxes, ChevronLeft, ChevronRight,
  KeyRound, Layers3, Settings2, Webhook,
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';

const items = [
  { label: 'Overview', to: '/overview', icon: Layers3, ready: true },
  { label: 'Event Flow', to: '/event-flow', icon: ArrowLeftRight, ready: true },
  { label: 'Events', to: '/events', icon: Activity, ready: true },
  { label: 'Deliveries', to: '/deliveries', icon: Webhook, ready: true },
  { label: 'Endpoints', to: '/endpoints', icon: Boxes, ready: true },
  { label: 'API Keys', to: '/api-keys', icon: KeyRound, ready: true },
  { label: 'Analytics', to: '/analytics', icon: BarChart3, ready: true },
  { label: 'Settings', to: '/settings', icon: Settings2, ready: true },
];

export default function Sidebar({ collapsed, onToggle, mobileOpen, onNavigate }) {
  const { workspace } = useAuth();
  const workspaceInitials = (workspace?.name || 'EF').split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase();
  return (
    <>
      {mobileOpen && <button className="sidebar-scrim" aria-label="Close navigation" onClick={onNavigate} />}
      <aside className={`sidebar ${collapsed ? 'sidebar-collapsed' : ''} ${mobileOpen ? 'sidebar-mobile-open' : ''}`}>
        <div className="brand-row">
          <div className="brand-mark"><Webhook size={19} strokeWidth={2.2} /></div>
          {!collapsed && <div className="brand-name">eventflow<span>DEVELOPER PLATFORM</span></div>}
          <button className="collapse-button" onClick={onToggle} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
          </button>
        </div>

        <div className="sidebar-section-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          {items.map(({ label, to, icon: Icon, ready }) => ready ? (
            <NavLink key={label} to={to} title={collapsed ? label : undefined} onClick={onNavigate} className={({ isActive }) => `nav-item ${isActive ? 'nav-item-active' : ''}`}>
              <Icon size={17} strokeWidth={1.8} /><span>{label}</span>
            </NavLink>
          ) : (
            <div key={label} className="nav-item nav-item-disabled" title={`${label} will be available in a later stage`}>
              <Icon size={17} strokeWidth={1.8} /><span>{label}</span>{!collapsed && <span className="nav-soon">Soon</span>}
            </div>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="workspace-avatar">{workspaceInitials}</div>
          {!collapsed && <div className="workspace-meta"><strong>{workspace?.name || 'Workspace'}</strong><span>Current workspace</span></div>}
          {!collapsed && <span className="workspace-dot" />}
        </div>
      </aside>
    </>
  );
}
