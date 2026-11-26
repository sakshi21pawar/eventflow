import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  AlertCircle, Boxes, Check, ChevronRight, CircleAlert, Copy, Eye, Link2,
  LoaderCircle, Plus, RefreshCw, ShieldCheck, ToggleLeft, ToggleRight, Trash2, X,
} from 'lucide-react';
import EmptyState from '../components/common/EmptyState.jsx';
import LoadingState from '../components/common/LoadingState.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import { endpointService } from '../services/endpoint.service.js';
import { getApiError } from '../services/api.js';

const suggestions = ['payment.completed', 'refund.processed', 'order.placed'];
const formatDate = (value) => value
  ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value))
  : '—';

function EndpointForm({ initial, onClose, onSave, saving, error }) {
  const [name, setName] = useState(initial?.name || '');
  const [url, setUrl] = useState(initial?.url || '');
  const [enabled, setEnabled] = useState(initial?.enabled ?? true);
  const [subscribedEvents, setSubscribedEvents] = useState(initial?.subscribedEvents || []);
  const [customEvent, setCustomEvent] = useState('');
  const [validationError, setValidationError] = useState('');

  const addEvent = (value) => {
    const normalized = value.trim();
    if (!normalized) return;
    if (normalized.length > 120) {
      setValidationError('Event types must be 120 characters or fewer.');
      return;
    }
    setSubscribedEvents((current) => current.includes(normalized) ? current : [...current, normalized]);
    setCustomEvent('');
    setValidationError('');
  };

  const submit = (event) => {
    event.preventDefault();
    setValidationError('');
    if (!name.trim()) return setValidationError('Enter an endpoint name.');
    if (!url.trim()) return setValidationError('Enter a destination URL.');
    try {
      const parsed = new URL(url.trim());
      if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) throw new Error();
    } catch {
      return setValidationError('Enter a valid HTTP or HTTPS URL.');
    }
    if (subscribedEvents.length === 0) return setValidationError('Choose at least one event type.');
    onSave({ name: name.trim(), url: url.trim(), subscribedEvents, ...(initial ? { enabled } : {}) });
  };

  return <>
    <button className="endpoint-overlay" aria-label="Close endpoint form" onClick={onClose} />
    <section className="endpoint-modal" role="dialog" aria-modal="true" aria-labelledby="endpoint-form-title">
      <header className="endpoint-modal-header"><div><span className="card-eyebrow">{initial ? 'ENDPOINT SETTINGS' : 'NEW DESTINATION'}</span><h2 id="endpoint-form-title">{initial ? 'Edit endpoint' : 'Add endpoint'}</h2></div><button className="icon-button" type="button" onClick={onClose} aria-label="Close"><X size={17} /></button></header>
      <form className="endpoint-form" onSubmit={submit}>
        <label className="endpoint-field">Endpoint name<input autoFocus maxLength={100} value={name} onChange={(event) => setName(event.target.value)} placeholder="Production webhook" /></label>
        <label className="endpoint-field">Destination URL<input type="url" value={url} onChange={(event) => setUrl(event.target.value)} placeholder="https://api.example.com/webhooks" /></label>
        <fieldset className="event-subscription-field"><legend>Event subscriptions</legend><p>Select common event types or add your own.</p><div className="event-suggestion-list">{suggestions.map((suggestion) => <button key={suggestion} type="button" className={`event-suggestion ${subscribedEvents.includes(suggestion) ? 'selected' : ''}`} onClick={() => subscribedEvents.includes(suggestion) ? setSubscribedEvents((current) => current.filter((item) => item !== suggestion)) : addEvent(suggestion)}>{subscribedEvents.includes(suggestion) && <Check size={12} />}{suggestion}</button>)}</div>
          <div className="custom-event-row"><input aria-label="Custom event type" maxLength={120} value={customEvent} onChange={(event) => setCustomEvent(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addEvent(customEvent); } }} placeholder="e.g. invoice.paid" /><button className="secondary-button" type="button" onClick={() => addEvent(customEvent)}><Plus size={14} />Add type</button></div>
          {subscribedEvents.length > 0 && <div className="selected-events" aria-label="Selected event subscriptions">{subscribedEvents.map((item) => <span className="selected-event" key={item}>{item}<button type="button" aria-label={`Remove ${item}`} onClick={() => setSubscribedEvents((current) => current.filter((entry) => entry !== item))}><X size={12} /></button></span>)}</div>}
        </fieldset>
        {initial && <label className="endpoint-enabled-field"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} /> Endpoint enabled</label>}
        {(validationError || error) && <div className="endpoint-form-error" role="alert"><CircleAlert size={15} />{validationError || error}</div>}
        <footer className="endpoint-modal-actions"><button className="secondary-button" type="button" onClick={onClose}>Cancel</button><button className="primary-button" type="submit" disabled={saving}>{saving && <LoaderCircle size={14} className="spin" />}{saving ? 'Saving…' : initial ? 'Save changes' : 'Create endpoint'}</button></footer>
      </form>
    </section>
  </>;
}

function SecretReveal({ secret, onDismiss }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  };
  return <>
    <button className="endpoint-overlay" aria-label="Close signing secret" onClick={onDismiss} />
    <section className="endpoint-modal secret-modal" role="dialog" aria-modal="true" aria-labelledby="secret-title">
      <header className="endpoint-modal-header"><div className="secret-icon"><ShieldCheck size={19} /></div><button className="icon-button" onClick={onDismiss} aria-label="Close"><X size={17} /></button></header>
      <div className="secret-content"><span className="card-eyebrow">SAVE THIS NOW</span><h2 id="secret-title">Endpoint created</h2><p>This signing secret is shown only once. Copy it and store it securely; EventFlow will not show it again.</p><code className="secret-value">{secret}</code><button className="secondary-button secret-copy" onClick={copy}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? 'Copied' : 'Copy signing secret'}</button><div className="secret-warning"><AlertCircle size={15} />Treat this secret like a password. Do not share it or place it in client side code.</div><button className="primary-button secret-done" onClick={onDismiss}>Done</button></div>
    </section>
  </>;
}

function EndpointDetails({ endpoint, onClose, onEdit, onToggle, toggling }) {
  return <>
    <button className="endpoint-drawer-scrim" aria-label="Close endpoint details" onClick={onClose} />
    <aside className="endpoint-drawer" aria-label="Endpoint details">
      <header className="endpoint-drawer-header"><div><span className="card-eyebrow">ENDPOINT DETAILS</span><h2>{endpoint.name}</h2></div><button className="icon-button" aria-label="Close details" onClick={onClose}><X size={17} /></button></header>
      <div className="endpoint-drawer-body">
        <div className="endpoint-drawer-status"><StatusBadge status={endpoint.enabled ? 'enabled' : 'disabled'} /><button className="text-button" disabled={toggling} onClick={() => onToggle(endpoint)}>{endpoint.enabled ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}{toggling ? 'Updating…' : endpoint.enabled ? 'Disable endpoint' : 'Enable endpoint'}</button></div>
        <section className="endpoint-detail-section"><span className="card-eyebrow">DESTINATION</span><div className="endpoint-detail-url"><Link2 size={15} /><a href={endpoint.url} target="_blank" rel="noreferrer">{endpoint.url}</a></div></section>
        <section className="endpoint-detail-section"><div className="endpoint-detail-heading"><span className="card-eyebrow">SUBSCRIBED EVENT TYPES</span><strong>{endpoint.subscribedEvents?.length || 0}</strong></div><div className="endpoint-detail-events">{(endpoint.subscribedEvents || []).map((type) => <code key={type}>{type}</code>)}</div></section>
        <section className="endpoint-detail-section endpoint-dates"><div><span className="card-eyebrow">CREATED</span><strong>{formatDate(endpoint.createdAt)}</strong></div><div><span className="card-eyebrow">LAST UPDATED</span><strong>{formatDate(endpoint.updatedAt || endpoint.createdAt)}</strong></div></section>
        <div className="endpoint-history-note"><Boxes size={15} /><span>Recent deliveries are not available through the current backend API.</span></div>
      </div>
      <footer className="endpoint-drawer-footer"><button className="secondary-button" onClick={() => onEdit(endpoint)}>Edit endpoint</button></footer>
    </aside>
  </>;
}

function EndpointSkeleton() {
  return <div className="endpoints-skeleton" aria-label="Loading endpoints"><div className="endpoint-skeleton-row" />{Array.from({ length: 4 }, (_, i) => <div key={i} className="endpoint-skeleton-row" />)}</div>;
}

export default function Endpoints() {
  const { refreshKey } = useOutletContext();
  const [endpoints, setEndpoints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [formError, setFormError] = useState('');
  const [notice, setNotice] = useState('');
  const [formEndpoint, setFormEndpoint] = useState(undefined);
  const [selected, setSelected] = useState(null);
  const [createdSecret, setCreatedSecret] = useState('');
  const [busyEndpointId, setBusyEndpointId] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      const result = await endpointService.list(signal);
      if (!signal?.aborted) setEndpoints(result);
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
    total: endpoints.length,
    enabled: endpoints.filter((endpoint) => endpoint.enabled).length,
    disabled: endpoints.filter((endpoint) => !endpoint.enabled).length,
  }), [endpoints]);

  const refresh = async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  };

  const saveEndpoint = async (values) => {
    setSaving(true);
    setFormError('');
    try {
      if (formEndpoint) {
        const updated = await endpointService.update(String(formEndpoint._id || formEndpoint.id), values);
        setEndpoints((current) => current.map((item) => String(item._id || item.id) === String(updated._id || updated.id) ? { ...item, ...updated } : item));
        if (selected && String(selected._id || selected.id) === String(updated._id || updated.id)) setSelected((current) => ({ ...current, ...updated }));
        setNotice('Endpoint updated.');
        setFormEndpoint(undefined);
      } else {
        const result = await endpointService.create(values);
        const { signingSecret, ...safeEndpoint } = result.endpoint;
        setEndpoints((current) => [safeEndpoint, ...current]);
        setFormEndpoint(undefined);
        setCreatedSecret(signingSecret || '');
      }
    } catch (requestError) {
      setFormError(getApiError(requestError));
    } finally {
      setSaving(false);
    }
  };

  const toggleEndpoint = async (endpoint) => {
    const endpointId = String(endpoint._id || endpoint.id);
    const nextEnabled = !endpoint.enabled;
    if (!nextEnabled && !window.confirm(`Disable “${endpoint.name}”? Future matching events will no longer be delivered to this destination.`)) return;
    setBusyEndpointId(endpointId);
    setNotice('');
    try {
      const updated = await endpointService.update(endpointId, { enabled: nextEnabled });
      setEndpoints((current) => current.map((item) => String(item._id || item.id) === endpointId ? { ...item, ...updated } : item));
      setSelected((current) => current && String(current._id || current.id) === endpointId ? { ...current, ...updated } : current);
      setNotice(`Endpoint ${nextEnabled ? 'enabled' : 'disabled'}.`);
    } catch (requestError) {
      setNotice(`Endpoint status was not changed: ${getApiError(requestError)}`);
    } finally {
      setBusyEndpointId('');
    }
  };

  const deleteEndpoint = async (endpoint) => {
    const endpointId = String(endpoint._id || endpoint.id);
    if (!window.confirm(`Delete “${endpoint.name}”? Future event deliveries to this destination will stop. Historical events and delivery attempts will be kept.`)) return;
    setBusyEndpointId(endpointId);
    setNotice('');
    try {
      await endpointService.remove(endpointId);
      setEndpoints((current) => current.filter((item) => String(item._id || item.id) !== endpointId));
      setSelected((current) => current && String(current._id || current.id) === endpointId ? null : current);
      setNotice(`Endpoint “${endpoint.name}” deleted. Historical delivery records are retained.`);
    } catch (requestError) {
      setNotice(`Endpoint was not deleted: ${getApiError(requestError)}`);
    } finally {
      setBusyEndpointId('');
    }
  };

  const viewEndpoint = async (endpoint) => {
    const id = String(endpoint._id || endpoint.id);
    try {
      const detail = await endpointService.details(id);
      setSelected(detail);
    } catch (requestError) {
      setNotice(`Endpoint details could not be loaded: ${getApiError(requestError)}`);
    }
  };

  const openEdit = (endpoint) => {
    setSelected(null);
    setFormError('');
    setFormEndpoint(endpoint);
  };

  return <div className="page-stack endpoints-page">
    <div className="page-intro endpoints-page-intro"><div><div className="eyebrow"><span className="eyebrow-line" /> DESTINATIONS</div><h1>Endpoints</h1><p>Manage webhook destinations connected to your workspace.</p></div><div className="endpoints-header-actions"><div className="events-total-card"><strong>{loading ? '—' : counts.total.toLocaleString()}</strong><span>total endpoints</span></div><button className="secondary-button events-refresh" onClick={refresh} disabled={refreshing}><RefreshCw size={14} className={refreshing ? 'spin' : ''} />Refresh</button><button className="primary-button add-endpoint-button" onClick={() => { setFormError(''); setFormEndpoint(null); }}><Plus size={15} />Add endpoint</button></div></div>

    {notice && <div className="endpoint-notice" role="status"><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice('')}><X size={14} /></button></div>}
    <section className="endpoint-summary-grid" aria-label="Endpoint summary">
      <article className="endpoint-summary-card"><span className="endpoint-summary-icon"><Boxes size={16} /></span><div><span>Total endpoints</span><strong>{loading ? '—' : counts.total.toLocaleString()}</strong></div></article>
      <article className="endpoint-summary-card"><span className="endpoint-summary-icon endpoint-summary-enabled"><Check size={16} /></span><div><span>Enabled</span><strong>{loading ? '—' : counts.enabled.toLocaleString()}</strong></div></article>
      <article className="endpoint-summary-card"><span className="endpoint-summary-icon endpoint-summary-disabled"><ToggleLeft size={16} /></span><div><span>Disabled</span><strong>{loading ? '—' : counts.disabled.toLocaleString()}</strong></div></article>
    </section>

    <section className="panel endpoint-table-panel"><div className="endpoint-table-heading"><div><span className="card-eyebrow">YOUR WORKSPACE</span><h2>Webhook destinations</h2></div><span className="endpoint-table-count">{loading ? 'Loading…' : `${counts.total} ${counts.total === 1 ? 'endpoint' : 'endpoints'}`}</span></div>
      {error && endpoints.length > 0 && <div className="inline-warning endpoint-inline-error"><CircleAlert size={14} />{error}<button className="text-button" onClick={() => load()}>Try again</button></div>}
      {loading ? <EndpointSkeleton /> : error && endpoints.length === 0 ? <div className="endpoint-load-error"><CircleAlert size={20} /><div><strong>Endpoints could not be loaded</strong><p>{error}</p><button className="primary-button" onClick={() => load()}>Retry</button></div></div> : endpoints.length === 0 ? <div className="endpoint-empty"><EmptyState title="No endpoints configured" description="Add a webhook destination to receive matching workspace events." /><button className="primary-button" onClick={() => { setFormError(''); setFormEndpoint(null); }}><Plus size={14} />Add endpoint</button></div> : <div className="table-scroll endpoint-table-scroll"><table className="data-table endpoint-table"><thead><tr><th>Name</th><th>Destination URL</th><th>Subscriptions</th><th>Status</th><th>Created</th><th>Actions</th></tr></thead><tbody>{endpoints.map((endpoint) => {
        const id = String(endpoint._id || endpoint.id);
        const busy = busyEndpointId === id;
        return <tr key={id}><td><button className="endpoint-name-button" onClick={() => viewEndpoint(endpoint)}><span className="endpoint-table-icon"><Boxes size={14} /></span><strong>{endpoint.name}</strong><ChevronRight size={13} /></button></td><td><a className="endpoint-url-link" href={endpoint.url} target="_blank" rel="noreferrer" title={endpoint.url}>{endpoint.url}</a></td><td><span className="endpoint-sub-count">{endpoint.subscribedEvents?.length || 0}</span><span className="endpoint-sub-types">{endpoint.subscribedEvents?.slice(0, 2).join(', ')}{endpoint.subscribedEvents?.length > 2 ? ` +${endpoint.subscribedEvents.length - 2}` : ''}</span></td><td><StatusBadge status={endpoint.enabled ? 'enabled' : 'disabled'} /></td><td>{formatDate(endpoint.createdAt)}</td><td><div className="endpoint-row-actions"><button aria-label={`View ${endpoint.name}`} title="View" disabled={busy} onClick={() => viewEndpoint(endpoint)}><Eye size={14} /></button><button aria-label={`Edit ${endpoint.name}`} title="Edit" disabled={busy} onClick={() => openEdit(endpoint)}><span className="endpoint-edit-glyph">✎</span></button><button aria-label={`${endpoint.enabled ? 'Disable' : 'Enable'} ${endpoint.name}`} title={endpoint.enabled ? 'Disable' : 'Enable'} disabled={busy} onClick={() => toggleEndpoint(endpoint)}>{endpoint.enabled ? <ToggleRight size={16} /> : <ToggleLeft size={16} />}</button><button className="endpoint-delete-action" aria-label={`Delete ${endpoint.name}`} title="Delete" disabled={busy} onClick={() => deleteEndpoint(endpoint)}><Trash2 size={14} /></button></div></td></tr>;
      })}</tbody></table></div>}
    </section>
    {formEndpoint !== undefined && <EndpointForm initial={formEndpoint || undefined} onClose={() => { setFormEndpoint(undefined); setFormError(''); }} onSave={saveEndpoint} saving={saving} error={formError} />}
    {createdSecret && <SecretReveal secret={createdSecret} onDismiss={() => setCreatedSecret('')} />}
    {selected && <EndpointDetails endpoint={selected} onClose={() => setSelected(null)} onEdit={openEdit} onToggle={toggleEndpoint} toggling={busyEndpointId === String(selected._id || selected.id)} />}
  </div>;
}
