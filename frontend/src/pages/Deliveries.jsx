import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import {
  AlertCircle, CalendarDays, Check, ChevronLeft, ChevronRight, CircleAlert,
  Clock3, Copy, FilterX, Play, RefreshCw, Search, ShieldCheck, X, XCircle,
} from 'lucide-react';
import EmptyState from '../components/common/EmptyState.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import { getApiError } from '../services/api.js';
import { deliveryService } from '../services/delivery.service.js';
import { endpointService } from '../services/endpoint.service.js';

const formatDate = (value, withTime = true) => value
  ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', ...(withTime ? { timeStyle: 'short' } : {}) }).format(new Date(value))
  : '—';
const shortId = (value) => value ? `${String(value).slice(0, 8)}…${String(value).slice(-5)}` : '—';

function DeliverySkeleton() {
  return <div className="delivery-skeleton" aria-label="Loading deliveries"><div className="delivery-skeleton-head" />{Array.from({ length: 6 }, (_, index) => <div className="delivery-skeleton-row" key={index}><i /><i /><i /><i /><i /><i /></div>)}</div>;
}

function CopyValue({ value, label }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(String(value));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1300);
    } catch {
      setCopied(false);
    }
  };
  return <button className="delivery-copy-button" onClick={copy} aria-label={`Copy ${label}`} title={`Copy ${label}`}>{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? 'Copied' : 'Copy'}</button>;
}

function DeliveryInspector({ deliveryId, onClose, onReplay, replaying, replayResult, reloadToken }) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [replayError, setReplayError] = useState('');
  const load = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      const result = await deliveryService.details(deliveryId, signal);
      if (!signal?.aborted) setDetail(result);
    } catch (requestError) {
      if (!signal?.aborted) setError(getApiError(requestError));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [deliveryId]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load, reloadToken]);

  const replay = async () => {
    if (!detail || detail.delivery.status !== 'failed_permanent') return;
    const confirmed = window.confirm('Replay this delivery? EventFlow will send the existing event to the same endpoint again. No new event will be created, and previous attempt history will be retained.');
    if (!confirmed) return;
    setReplayError('');
    const result = await onReplay(detail.delivery._id);
    if (!result?.ok) setReplayError(result?.error || 'Replay request failed.');
  };

  const eventJson = useMemo(() => detail?.event ? JSON.stringify(detail.event.data, null, 2) : '', [detail]);
  return <>
    <button className="delivery-drawer-scrim" aria-label="Close delivery inspector" onClick={onClose} />
    <aside className="delivery-inspector" aria-label="Delivery inspector">
      <header className="delivery-inspector-header"><div><span className="card-eyebrow">DELIVERY INSPECTOR</span><h2>Delivery details</h2></div><button className="icon-button" onClick={onClose} aria-label="Close inspector"><X size={17} /></button></header>
      {loading ? <div className="delivery-inspector-loading">Loading delivery details…</div> : error ? <div className="delivery-inspector-error"><CircleAlert size={19} /><div><strong>Delivery could not be loaded</strong><p>{error}</p><button className="text-button" onClick={() => load()}>Try again</button></div></div> : detail && <div className="delivery-inspector-body">
        <section className="delivery-id-card"><div><span className="card-eyebrow">DELIVERY ID</span><code>{detail.delivery._id}</code></div><CopyValue value={detail.delivery._id} label="delivery ID" /></section>
        <section className="delivery-info-section"><div className="delivery-inspector-section-head"><span className="card-eyebrow">CURRENT STATE</span><StatusBadge status={detail.delivery.status} />{detail.delivery.status === 'failed_permanent' && <button className="primary-button delivery-replay-button" disabled={replaying} onClick={replay}><Play size={13} />{replaying ? 'Queueing…' : 'Replay'}</button>}</div>
          {replayResult && <div className="delivery-replay-result" role="status"><Check size={14} />Replay queued. Current delivery state: <StatusBadge status={replayResult.status || 'pending'} />{replayResult.jobId && <span className="delivery-job-id">Job {shortId(replayResult.jobId)}</span>}</div>}
          {replayError && <div className="delivery-replay-error" role="alert"><CircleAlert size={14} />{replayError}</div>}
          <div className="delivery-meta-grid"><div><span>Workspace</span><code>{String(detail.delivery.workspaceId)}</code></div><div><span>Attempts</span><strong>{detail.delivery.attemptCount}</strong></div><div><span>Created</span><strong>{formatDate(detail.delivery.createdAt)}</strong></div><div><span>Updated</span><strong>{formatDate(detail.delivery.updatedAt)}</strong></div></div>
        </section>

        <section className="delivery-info-section"><div className="delivery-section-title"><span className="card-eyebrow">EVENT</span></div>{detail.event ? <><div className="delivery-associated-summary"><div><span>Event type</span><strong>{detail.event.type}</strong></div><div><span>Event ID</span><code>{detail.event.eventId}</code></div><div><span>Created</span><strong>{formatDate(detail.event.createdAt)}</strong></div></div><span className="delivery-subheading">Event payload</span><pre className="delivery-json">{eventJson}</pre></> : <p className="delivery-unavailable">The associated event is unavailable in this workspace.</p>}</section>

        <section className="delivery-info-section"><div className="delivery-section-title"><span className="card-eyebrow">ENDPOINT</span></div>{detail.endpoint ? <><div className="delivery-endpoint-heading"><strong>{detail.endpoint.name}</strong><StatusBadge status={detail.endpoint.enabled ? 'enabled' : 'disabled'} /></div><a className="delivery-endpoint-url" href={detail.endpoint.url} target="_blank" rel="noreferrer">{detail.endpoint.url}</a></> : <p className="delivery-unavailable">The endpoint is no longer available in this workspace. Its delivery history is retained.</p>}</section>

        <section className="delivery-info-section delivery-attempts-section"><div className="delivery-section-title"><span className="card-eyebrow">ATTEMPT HISTORY</span><strong>{detail.attempts.length} {detail.attempts.length === 1 ? 'attempt' : 'attempts'}</strong></div>
          {detail.attempts.length ? <ol className="delivery-attempt-timeline">{detail.attempts.map((attempt) => <li className={`delivery-attempt ${attempt.status === 'success' ? 'attempt-success' : 'attempt-failed'}`} key={attempt._id}><span className="delivery-attempt-marker">{attempt.status === 'success' ? <Check size={12} /> : <XCircle size={12} />}</span><article className="delivery-attempt-card"><div className="delivery-attempt-top"><div><strong>Attempt {attempt.attemptNumber}</strong><StatusBadge status={attempt.status} /></div><span>{formatDate(attempt.startedAt)}</span></div><div className="delivery-attempt-fields"><div><span>Started</span><strong>{formatDate(attempt.startedAt)}</strong></div><div><span>Completed</span><strong>{formatDate(attempt.completedAt)}</strong></div><div><span>HTTP status</span><strong>{attempt.httpStatusCode ?? 'No response'}</strong></div><div><span>Duration</span><strong>{attempt.durationMs == null ? '—' : `${attempt.durationMs} ms`}</strong></div></div>
            {attempt.errorMessage && <div className="delivery-attempt-error"><AlertCircle size={13} /><span>{attempt.errorMessage}</span></div>}
            <div className="delivery-response-block"><span>Response body</span>{attempt.responseBody ? <pre>{attempt.responseBody}</pre> : <p>{attempt.errorMessage && attempt.httpStatusCode == null ? 'No HTTP response was received for this network failure.' : 'No response body was stored for this attempt.'}</p>}</div>
          </article></li>)}</ol> : <EmptyState title="No attempts recorded" description="Attempt details will appear after the worker starts processing this delivery." />}
        </section>
      </div>}
    </aside>
  </>;
}

export default function Deliveries() {
  const { refreshKey } = useOutletContext();
  const [deliveries, setDeliveries] = useState([]);
  const [stats, setStats] = useState(null);
  const [endpoints, setEndpoints] = useState([]);
  const [eventTypes, setEventTypes] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 10, total: 0, totalPages: 1 });
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [status, setStatus] = useState('');
  const [endpointId, setEndpointId] = useState('');
  const [eventType, setEventType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState('');
  const [loading, setLoading] = useState(true);
  const [filterLoading, setFilterLoading] = useState(true);
  const [error, setError] = useState('');
  const [filtersError, setFiltersError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [replayId, setReplayId] = useState('');
  const [replayResult, setReplayResult] = useState(null);
  const [inspectorReload, setInspectorReload] = useState(0);
  const [optionsReload, setOptionsReload] = useState(0);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const params = useMemo(() => {
    const value = { page, pageSize: 10 };
    if (debouncedSearch) value.search = debouncedSearch;
    if (status) value.status = status;
    if (endpointId) value.endpointId = endpointId;
    if (eventType) value.eventType = eventType;
    if (from) value.from = from;
    if (to) value.to = to;
    return value;
  }, [page, debouncedSearch, status, endpointId, eventType, from, to]);

  const loadRows = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      const result = await deliveryService.list(params, signal);
      if (!signal?.aborted) {
        setDeliveries(result.deliveries);
        setPagination(result.pagination);
        if (result.pagination.page !== page) setPage(result.pagination.page);
      }
    } catch (requestError) {
      if (!signal?.aborted) setError(getApiError(requestError));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [params, page]);

  useEffect(() => {
    const controller = new AbortController();
    loadRows(controller.signal);
    return () => controller.abort();
  }, [loadRows, refreshKey]);

  useEffect(() => {
    const controller = new AbortController();
    setFilterLoading(true);
    Promise.all([
      deliveryService.stats(controller.signal),
      deliveryService.eventTypes(controller.signal),
      endpointService.list(controller.signal),
    ]).then(([nextStats, types, nextEndpoints]) => {
      if (controller.signal.aborted) return;
      setStats(nextStats);
      setEventTypes(types);
      setEndpoints(nextEndpoints);
      setFiltersError('');
    }).catch((requestError) => {
      if (!controller.signal.aborted) setFiltersError(getApiError(requestError));
    }).finally(() => {
      if (!controller.signal.aborted) setFilterLoading(false);
    });
    return () => controller.abort();
  }, [refreshKey, optionsReload]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      await Promise.all([loadRows(), deliveryService.stats().then(setStats)]);
      setInspectorReload((current) => current + 1);
      setOptionsReload((current) => current + 1);
    } catch {
      // loadRows reports its own error; stats refresh failure leaves the last known counts visible.
    } finally {
      setRefreshing(false);
    }
  };

  const replay = async (id) => {
    setReplayId(String(id));
    setReplayResult(null);
    try {
      const result = await deliveryService.replay(id);
      setReplayResult(result);
      await loadRows();
      try { setStats(await deliveryService.stats()); } catch { /* Keep last known summary. */ }
      setInspectorReload((current) => current + 1);
      return { ok: true };
    } catch (requestError) {
      return { ok: false, error: getApiError(requestError) };
    } finally {
      setReplayId('');
    }
  };

  const clearFilters = () => {
    setSearch(''); setDebouncedSearch(''); setStatus(''); setEndpointId(''); setEventType(''); setFrom(''); setTo(''); setPage(1);
  };
  const filtersActive = Boolean(search || status || endpointId || eventType || from || to);
  const statsCards = [
    { label: 'Total deliveries', value: stats?.total, tone: 'all' },
    { label: 'Successful', value: stats?.success, tone: 'success' },
    { label: 'Pending / Processing', value: stats?.pendingProcessing, tone: 'pending' },
    { label: 'Failed', value: stats?.failed, tone: 'failed' },
    { label: 'Permanently failed', value: stats?.failedPermanent, tone: 'permanent' },
  ];

  return <div className="page-stack deliveries-page">
    <div className="page-intro deliveries-page-intro"><div><div className="eyebrow"><span className="eyebrow-line" /> DELIVERY MONITOR</div><h1>Deliveries</h1><p>Monitor webhook delivery attempts across your workspace.</p></div><div className="deliveries-header-actions"><div className="events-total-card"><strong>{loading ? '—' : pagination.total.toLocaleString()}</strong><span>matching deliveries</span></div><button className="secondary-button events-refresh" onClick={refresh} disabled={refreshing}><RefreshCw size={14} className={refreshing ? 'spin' : ''} />Refresh</button></div></div>

    <section className="delivery-summary-grid" aria-label="Delivery statistics">{statsCards.map((card) => <article className={`delivery-summary-card delivery-summary-${card.tone}`} key={card.label}><span>{card.label}</span><strong>{stats ? Number(card.value || 0).toLocaleString() : '—'}</strong></article>)}</section>

    <section className="panel deliveries-panel"><div className="delivery-panel-heading"><div><span className="card-eyebrow">WORKSPACE ACTIVITY</span><h2>Webhook deliveries</h2></div><span className="delivery-panel-count">{loading ? 'Loading…' : `${pagination.total.toLocaleString()} results`}</span></div>
      <div className="delivery-filter-bar"><label className="delivery-search"><Search size={15} /><input aria-label="Search by delivery ID or event ID" placeholder="Search delivery ID or event ID…" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></label>
        <label className="delivery-filter-select"><span>Status</span><select aria-label="Filter by status" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="">All statuses</option><option value="success">Succeeded</option><option value="pending">Pending</option><option value="processing">Processing</option><option value="failed">Failed</option><option value="failed_permanent">Failed permanently</option></select></label>
        <label className="delivery-filter-select"><span>Endpoint</span><select aria-label="Filter by endpoint" value={endpointId} disabled={filterLoading} onChange={(event) => { setEndpointId(event.target.value); setPage(1); }}><option value="">All endpoints</option>{endpoints.map((endpoint) => <option key={endpoint._id} value={endpoint._id}>{endpoint.name}</option>)}</select></label>
        <label className="delivery-filter-select delivery-event-filter"><span>Event type</span><select aria-label="Filter by event type" value={eventType} disabled={filterLoading} onChange={(event) => { setEventType(event.target.value); setPage(1); }}><option value="">All event types</option>{eventTypes.map((type) => <option key={type} value={type}>{type}</option>)}</select></label>
        <label className="delivery-date-filter"><CalendarDays size={13} /><span>From</span><input aria-label="From date" type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} /></label><label className="delivery-date-filter"><CalendarDays size={13} /><span>To</span><input aria-label="To date" type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} /></label>
        {filtersActive && <button className="clear-filter-button" onClick={clearFilters}><FilterX size={14} />Clear</button>}
      </div>
      {filtersError && <div className="inline-warning delivery-filter-error"><CircleAlert size={14} />Filter options or summary could not be loaded: {filtersError}<button className="text-button" onClick={refresh}>Retry</button></div>}
      {error && deliveries.length > 0 && <div className="inline-warning delivery-inline-error"><CircleAlert size={14} />{error}<button className="text-button" onClick={() => loadRows()}>Retry</button></div>}
      {loading ? <DeliverySkeleton /> : error && deliveries.length === 0 ? <div className="delivery-load-error"><CircleAlert size={20} /><div><strong>Deliveries could not be loaded</strong><p>{error}</p><button className="primary-button" onClick={() => loadRows()}>Retry</button></div></div> : deliveries.length === 0 ? <EmptyState title={filtersActive ? 'No matching deliveries' : 'No deliveries yet'} description={filtersActive ? 'Adjust the search or filters and try again.' : 'Webhook deliveries will appear here when events match an enabled endpoint.'} /> : <div className="table-scroll delivery-table-scroll"><table className="data-table delivery-table"><thead><tr><th>Delivery ID</th><th>Event</th><th>Endpoint</th><th>Status</th><th>Attempts</th><th>Last attempt</th><th>Created</th></tr></thead><tbody>{deliveries.map((delivery) => <tr key={delivery._id} className="delivery-table-row" tabIndex={0} onClick={() => { setSelectedId(delivery._id); setReplayResult(null); }} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedId(delivery._id); setReplayResult(null); } }} aria-label={`Inspect delivery ${delivery._id}`}><td><button className="delivery-id-link" onClick={(event) => { event.stopPropagation(); setSelectedId(delivery._id); setReplayResult(null); }}>{shortId(delivery._id)}</button></td><td><span className="delivery-event-type">{delivery.event?.type || 'Event unavailable'}</span><code className="delivery-event-id">{delivery.eventId}</code></td><td><span className="delivery-endpoint-name">{delivery.endpoint?.name || 'Endpoint removed'}</span>{delivery.endpoint && <span className="delivery-endpoint-url">{delivery.endpoint.url}</span>}</td><td><StatusBadge status={delivery.status} /></td><td>{delivery.attemptCount}</td><td className="muted-cell">{formatDate(delivery.latestAttemptAt)}</td><td className="muted-cell">{formatDate(delivery.createdAt)}</td></tr>)}</tbody></table></div>}
      <div className="delivery-pagination"><span>Showing <strong>{pagination.total ? (pagination.page - 1) * pagination.pageSize + 1 : 0}–{Math.min(pagination.page * pagination.pageSize, pagination.total)}</strong> of <strong>{pagination.total.toLocaleString()}</strong> deliveries</span><div className="pagination-controls"><button aria-label="Previous page" disabled={pagination.page <= 1 || loading} onClick={() => setPage((current) => Math.max(1, current - 1))}><ChevronLeft size={15} />Previous</button><span>Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong></span><button aria-label="Next page" disabled={pagination.page >= pagination.totalPages || loading} onClick={() => setPage((current) => current + 1)}>Next<ChevronRight size={15} /></button></div></div>
    </section>
    {selectedId && <DeliveryInspector deliveryId={selectedId} onClose={() => setSelectedId('')} onReplay={replay} replaying={replayId === selectedId} replayResult={replayResult} reloadToken={inspectorReload} />}
  </div>;
}
