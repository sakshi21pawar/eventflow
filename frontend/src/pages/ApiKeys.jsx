import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { AlertCircle, Check, CircleAlert, Copy, KeyRound, Plus, RefreshCw, ShieldCheck, X } from 'lucide-react';
import EmptyState from '../components/common/EmptyState.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import { apiKeyService } from '../services/apiKey.service.js';
import { getApiError } from '../services/api.js';

const formatDate = (value) => value
  ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
  : '—';

function ApiKeySkeleton() {
  return <div className="api-key-skeleton" aria-label="Loading API keys">{Array.from({ length: 4 }, (_, index) => <div key={index} />)}</div>;
}

function ApiKeyForm({ onClose, onCreate, saving, error }) {
  const [name, setName] = useState('');
  const [validationError, setValidationError] = useState('');
  const submit = (event) => {
    event.preventDefault();
    if (!name.trim()) {
      setValidationError('Enter a name for this API key.');
      return;
    }
    if (name.trim().length > 100) {
      setValidationError('API key names must be 100 characters or fewer.');
      return;
    }
    setValidationError('');
    onCreate(name.trim());
  };

  return <>
    <button className="api-key-overlay" aria-label="Close create API key dialog" onClick={onClose} />
    <section className="api-key-modal" role="dialog" aria-modal="true" aria-labelledby="api-key-form-title">
      <header className="api-key-modal-header"><div><span className="card-eyebrow">PRODUCER CREDENTIAL</span><h2 id="api-key-form-title">Create API key</h2></div><button className="icon-button" onClick={onClose} aria-label="Close"><X size={17} /></button></header>
      <form className="api-key-form" onSubmit={submit}>
        <p>Name this key after the application that will use it. The key will authenticate event ingestion requests from that application.</p>
        <label className="api-key-field">Key name<input autoFocus maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="PaymentApp production" /></label>
        {(validationError || error) && <div className="api-key-form-error" role="alert"><CircleAlert size={14} />{validationError || error}</div>}
        <footer className="api-key-modal-actions"><button className="secondary-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={saving}>{saving ? 'Creating…' : 'Create API key'}</button></footer>
      </form>
    </section>
  </>;
}

function RawKeyReveal({ apiKey, onClose }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(apiKey);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  return <>
    <button className="api-key-overlay" aria-label="Close API key reveal" onClick={onClose} />
    <section className="api-key-modal raw-key-modal" role="dialog" aria-modal="true" aria-labelledby="raw-key-title">
      <header className="api-key-modal-header"><span className="api-key-reveal-icon"><ShieldCheck size={19} /></span><button className="icon-button" onClick={onClose} aria-label="Close"><X size={17} /></button></header>
      <div className="raw-key-content"><span className="card-eyebrow">COPY AND STORE SECURELY</span><h2 id="raw-key-title">API key created</h2><p>This is the only time the complete key will be shown. Save it in your application’s secret manager. EventFlow stores only its SHA-256 hash.</p><code className="raw-api-key-value" aria-label="New API key">{apiKey}</code><button className="secondary-button raw-key-copy" onClick={copy}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? 'Copied' : 'Copy API key'}</button><div className="raw-key-warning"><AlertCircle size={15} />Anyone with this key can send events to this workspace. Do not commit it to source control or share it.</div><button className="primary-button raw-key-done" onClick={onClose}>Done</button></div>
    </section>
  </>;
}

export default function ApiKeys() {
  const { refreshKey } = useOutletContext();
  const [apiKeys, setApiKeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [rawKey, setRawKey] = useState('');
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      const result = await apiKeyService.list(signal);
      if (!signal?.aborted) setApiKeys(result);
    } catch (requestError) {
      if (!signal?.aborted) setError(getApiError(requestError));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load, refreshKey]);

  const counts = useMemo(() => ({
    total: apiKeys.length,
    active: apiKeys.filter((item) => item.status === 'active').length,
    revoked: apiKeys.filter((item) => item.status === 'revoked').length,
  }), [apiKeys]);

  const refresh = async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  };

  const createKey = async (name) => {
    setCreating(true);
    setFormError('');
    try {
      const result = await apiKeyService.create(name);
      const safeDetails = result.keyDetails;
      setApiKeys((current) => [safeDetails, ...current]);
      setFormOpen(false);
      setRawKey(result.apiKey || '');
    } catch (requestError) {
      setFormError(getApiError(requestError));
    } finally {
      setCreating(false);
    }
  };

  const revoke = async (apiKey) => {
    if (apiKey.status === 'revoked') return;
    const confirmed = window.confirm(`Revoke “${apiKey.name}”? Applications using this key will no longer be able to authenticate event ingestion requests. Existing events and deliveries will be preserved.`);
    if (!confirmed) return;
    const id = String(apiKey.id || apiKey._id);
    setRevokingId(id);
    setNotice('');
    try {
      const result = await apiKeyService.revoke(id);
      setApiKeys((current) => current.map((item) => String(item.id || item._id) === id ? { ...item, ...result.apiKey } : item));
      setNotice(result.message || 'API key revoked.');
    } catch (requestError) {
      setNotice(`API key was not revoked: ${getApiError(requestError)}`);
    } finally {
      setRevokingId('');
    }
  };

  const closeRawKey = () => setRawKey('');

  return <div className="page-stack api-keys-page">
    <div className="page-intro api-keys-page-intro"><div><div className="eyebrow"><span className="eyebrow-line" /> ACCESS CREDENTIALS</div><h1>API Keys</h1><p>Manage credentials used by applications to send events to EventFlow.</p></div><div className="api-keys-header-actions"><div className="events-total-card"><strong>{loading ? '—' : counts.total.toLocaleString()}</strong><span>total API keys</span></div><button className="secondary-button events-refresh" onClick={refresh} disabled={refreshing}><RefreshCw size={14} className={refreshing ? 'spin' : ''} />Refresh</button><button className="primary-button" onClick={() => { setFormError(''); setFormOpen(true); }}><Plus size={15} />Create API key</button></div></div>

    {notice && <div className="api-key-notice" role="status"><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice('')}><X size={14} /></button></div>}
    <section className="api-key-summary-grid" aria-label="API key summary">
      <article className="api-key-summary-card"><span className="api-key-summary-icon"><KeyRound size={16} /></span><div><span>Total API keys</span><strong>{loading ? '—' : counts.total.toLocaleString()}</strong></div></article>
      <article className="api-key-summary-card"><span className="api-key-summary-icon api-key-summary-active"><Check size={16} /></span><div><span>Active</span><strong>{loading ? '—' : counts.active.toLocaleString()}</strong></div></article>
      <article className="api-key-summary-card"><span className="api-key-summary-icon api-key-summary-revoked"><X size={16} /></span><div><span>Revoked</span><strong>{loading ? '—' : counts.revoked.toLocaleString()}</strong></div></article>
    </section>

    <section className="panel api-key-table-panel"><div className="api-key-table-heading"><div><span className="card-eyebrow">WORKSPACE CREDENTIALS</span><h2>Producer API keys</h2></div><span className="api-key-table-count">{loading ? 'Loading…' : `${counts.total} ${counts.total === 1 ? 'key' : 'keys'}`}</span></div>
      {error && apiKeys.length > 0 && <div className="inline-warning api-key-inline-error"><CircleAlert size={14} />{error}<button className="text-button" onClick={() => load()}>Retry</button></div>}
      {loading ? <ApiKeySkeleton /> : error && apiKeys.length === 0 ? <div className="api-key-load-error"><CircleAlert size={20} /><div><strong>API keys could not be loaded</strong><p>{error}</p><button className="primary-button" onClick={() => load()}>Retry</button></div></div> : apiKeys.length === 0 ? <div className="api-key-empty"><EmptyState title="No API keys yet" description="Create a key for an application that sends events to this workspace." /><button className="primary-button" onClick={() => { setFormError(''); setFormOpen(true); }}><Plus size={14} />Create API key</button></div> : <div className="table-scroll api-key-table-scroll"><table className="data-table api-key-table"><thead><tr><th>Name</th><th>Key prefix</th><th>Created</th><th>Status</th><th>Actions</th></tr></thead><tbody>{apiKeys.map((apiKey) => {
        const id = String(apiKey.id || apiKey._id);
        const busy = revokingId === id;
        return <tr key={id}><td><div className="api-key-name"><span className="api-key-row-icon"><KeyRound size={14} /></span><strong>{apiKey.name}</strong></div></td><td><code className="api-key-prefix">{apiKey.keyPrefix}</code></td><td className="muted-cell">{formatDate(apiKey.createdAt)}</td><td><StatusBadge status={apiKey.status} /></td><td><button className={`api-key-revoke-button ${apiKey.status === 'revoked' ? 'is-revoked' : ''}`} disabled={busy || apiKey.status === 'revoked'} onClick={() => revoke(apiKey)}>{busy ? 'Revoking…' : apiKey.status === 'revoked' ? 'Revoked' : 'Revoke'}</button></td></tr>;
      })}</tbody></table></div>}
    </section>
    {formOpen && <ApiKeyForm onClose={() => { setFormOpen(false); setFormError(''); }} onCreate={createKey} saving={creating} error={formError} />}
    {rawKey && <RawKeyReveal apiKey={rawKey} onClose={closeRawKey} />}
  </div>;
}
