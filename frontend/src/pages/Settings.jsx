import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity, AlertCircle, Check, CircleHelp, Copy, KeyRound, LockKeyhole,
  RefreshCw, ShieldCheck, UserRound, Webhook, Workflow,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { systemService } from '../services/system.service.js';
import frontendPackage from '../../package.json';

function WorkspaceId({ id }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const copy = async () => {
    if (!id) return;
    try {
      await navigator.clipboard.writeText(String(id));
      setCopied(true);
      setCopyError(false);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
      setCopyError(true);
    }
  };
  return <div className="settings-copy-field"><code>{id || 'Workspace ID unavailable'}</code><button className="settings-copy-button" onClick={copy} disabled={!id} aria-label="Copy workspace ID" title="Copy workspace ID">{copied ? <><Check size={14} />Copied</> : <><Copy size={14} />Copy</>}</button>{copyError && <span role="status">Clipboard access unavailable.</span>}</div>;
}

function SettingsSection({ icon: Icon, eyebrow, title, description, children, className = '' }) {
  return <section className={`panel settings-section ${className}`}><div className="settings-section-heading"><span className="settings-section-icon"><Icon size={17} /></span><div><span className="card-eyebrow">{eyebrow}</span><h2>{title}</h2><p>{description}</p></div></div>{children}</section>;
}

export default function Settings() {
  const { user, workspace } = useAuth();
  const [health, setHealth] = useState({ status: 'checking', detail: '' });
  const [checking, setChecking] = useState(false);

  const checkHealth = useCallback(async (signal) => {
    setChecking(true);
    setHealth({ status: 'checking', detail: '' });
    try {
      const result = await systemService.health(signal);
      if (!signal?.aborted) setHealth({ status: result?.status === 'ok' ? 'connected' : 'unknown', detail: result?.service || 'Health endpoint responded' });
    } catch (error) {
      if (!signal?.aborted) setHealth({ status: 'unavailable', detail: error.name === 'AbortError' ? '' : error.message || 'Could not reach the backend health endpoint.' });
    } finally {
      if (!signal?.aborted) setChecking(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    checkHealth(controller.signal);
    return () => controller.abort();
  }, [checkHealth]);

  const refreshHealth = () => checkHealth();
  const healthLabel = health.status === 'connected' ? 'Connected' : health.status === 'checking' ? 'Checking' : health.status === 'unknown' ? 'Responded' : 'Unavailable';

  return <div className="page-stack settings-page">
    <div className="page-intro settings-page-intro"><div><div className="eyebrow"><span className="eyebrow-line" /> PREFERENCES & SECURITY</div><h1>Settings</h1><p>Workspace, account, and integration information for EventFlow.</p></div></div>

    <div className="settings-grid">
      <SettingsSection icon={Workflow} eyebrow="WORKSPACE" title="Workspace details" description="The workspace currently selected for this signed-in account." className="settings-workspace-section">
        <div className="settings-data-list"><div className="settings-data-row"><span>Workspace name</span><strong>{workspace?.name || 'Workspace name unavailable'}</strong></div><div className="settings-data-row settings-id-row"><span>Workspace ID</span><WorkspaceId id={workspace?.id} /></div></div>
        <div className="settings-info-note"><CircleHelp size={15} /><span>Workspace renaming is unavailable because the backend does not provide a workspace update API.</span></div>
      </SettingsSection>

      <SettingsSection icon={UserRound} eyebrow="ACCOUNT" title="Signed-in account" description="Profile details associated with your current session." className="settings-account-section">
        <div className="settings-account-card"><span className="settings-account-avatar">{(user?.name || user?.email || 'EF').split(/[\s@]/).filter(Boolean).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}</span><div><strong>{user?.name || 'Name unavailable'}</strong><span>{user?.email || 'Email unavailable'}</span></div></div>
        <div className="settings-info-note"><CircleHelp size={15} /><span>Profile editing and password changes are unavailable; the backend exposes no secure update endpoints.</span></div>
      </SettingsSection>

      <SettingsSection icon={LockKeyhole} eyebrow="SECURITY" title="Authentication and signing" description="How EventFlow protects producer and webhook traffic." className="settings-security-section">
        <div className="settings-security-grid"><article className="settings-security-item"><span className="settings-security-mark"><KeyRound size={16} /></span><div><strong>Producer authentication</strong><p>Applications authenticate event ingestion with an API key using the Authorization Bearer header or the x-api-key header.</p><Link to="/api-keys">Manage API keys <span aria-hidden="true">→</span></Link></div></article><article className="settings-security-item"><span className="settings-security-mark settings-hmac-mark"><ShieldCheck size={16} /></span><div><strong>Webhook signing</strong><p>Webhook requests use HMAC-SHA256 over the timestamp, a period, and the raw request body. Signatures include t= and v1= values. Signing secrets are shown once when an endpoint is created.</p><Link to="/endpoints">Manage endpoints <span aria-hidden="true">→</span></Link></div></article></div>
        <div className="settings-security-footnote"><ShieldCheck size={14} />Stored credentials are not displayed on this page.</div>
      </SettingsSection>

      <SettingsSection icon={Activity} eyebrow="APPLICATION" title="EventFlow status" description="Application information and a live check of the configured backend API." className="settings-application-section">
        <div className="settings-app-list"><div className="settings-app-row"><span>Dashboard version</span><strong>{frontendPackage.version}</strong></div><div className="settings-app-row"><span>Backend API</span><div className={`settings-health-pill settings-health-${health.status}`}><i />{healthLabel}{health.detail && <span>{health.detail}</span>}</div></div><div className="settings-app-row settings-app-description"><span>About EventFlow</span><p>A workspace-scoped platform for accepting application events and delivering signed webhooks to configured destinations.</p></div></div>
        {health.status === 'unavailable' && <div className="settings-health-error" role="status"><AlertCircle size={14} />{health.detail}</div>}
        <button className="secondary-button settings-health-refresh" onClick={refreshHealth} disabled={checking}><RefreshCw size={14} className={checking ? 'spin' : ''} />Check connection</button>
      </SettingsSection>
    </div>
    <div className="settings-footer-note"><Webhook size={14} />Settings shows information supported by the current backend. No account or workspace data was changed.</div>
  </div>;
}
