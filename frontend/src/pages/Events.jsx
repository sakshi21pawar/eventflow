import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { CalendarDays, Check, ChevronLeft, ChevronRight, CircleAlert, Copy, FileJson2, FilterX, RefreshCw, Search, X } from 'lucide-react';
import EmptyState from '../components/common/EmptyState.jsx';
import LoadingState from '../components/common/LoadingState.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import { eventService } from '../services/event.service.js';
import { getApiError } from '../services/api.js';

const formatDate = (value, options = {}) => value
  ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', ...options }).format(new Date(value))
  : '—';

function EventTableSkeleton() {
  return <div className="events-skeleton" aria-label="Loading events"><div className="skeleton-table-head" />{Array.from({ length: 6 }, (_, index) => <div className="skeleton-table-row" key={index}><i /><i /><i /><i /><i /></div>)}</div>;
}

function CopyButton({ value, label }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1300);
    } catch {
      setCopied(false);
    }
  };
  return <button className="copy-button" onClick={copy} title={`Copy ${label}`} aria-label={`Copy ${label}`}>{copied ? <><Check size={13} /> Copied</> : <><Copy size={13} /> Copy</>}</button>;
}

function EventInspector({ eventId, onClose }) {
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async (signal) => {
    setLoading(true); setError('');
    try { setDetail(await eventService.details(eventId, signal)); }
    catch (requestError) {
      if (!signal?.aborted) setError(getApiError(requestError));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [eventId]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load]);

  const payload = useMemo(() => detail ? JSON.stringify(detail.event.data, null, 2) : '', [detail]);
  return <>
    <button className="event-drawer-scrim" aria-label="Close event details" onClick={onClose} />
    <aside className="event-inspector" aria-label="Event details">
      <div className="event-inspector-header"><div><span className="card-eyebrow">EVENT INSPECTOR</span><h2>Event details</h2></div><button className="icon-button" onClick={onClose} aria-label="Close details"><X size={17} /></button></div>
      {loading ? <LoadingState label="Loading event details…" /> : error ? <div className="inspector-error"><CircleAlert size={18} /><div><strong>Couldn’t load event</strong><p>{error}</p><button className="text-button" onClick={() => load()}>Try again</button></div></div> : detail && <div className="event-inspector-body">
        <div className="inspector-event-id"><div><span className="card-eyebrow">PUBLIC EVENT ID</span><code>{detail.event.eventId}</code></div><CopyButton value={detail.event.eventId} label="event ID" /></div>
        <div className="inspector-meta-grid">
          <div><span>Event type</span><strong>{detail.event.type}</strong></div>
          <div><span>Status</span><StatusBadge status={detail.status} /></div>
          <div><span>Workspace ID</span><code>{String(detail.event.workspaceId)}</code></div>
          <div><span>Created</span><strong>{formatDate(detail.event.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}</strong></div>
          <div><span>Last updated</span><strong>{formatDate(detail.event.updatedAt, { dateStyle: 'medium', timeStyle: 'short' })}</strong></div>
        </div>

        <section className="inspector-section"><div className="inspector-section-heading"><div><FileJson2 size={15} /><strong>Payload</strong></div><CopyButton value={payload} label="JSON payload" /></div><pre className="event-json-viewer"><code>{payload || '{}'}</code></pre></section>

        <section className="inspector-section"><div className="inspector-section-heading"><div><strong>Associated deliveries</strong></div><span className="subtle-count">{detail.deliveries.length} total</span></div>
          {detail.deliveries.length ? <div className="inspector-deliveries">{detail.deliveries.map((delivery) => <article className="inspector-delivery-card" key={delivery.deliveryId}>
            <div className="inspector-delivery-head"><code>{String(delivery.deliveryId)}</code><StatusBadge status={delivery.status} /></div>
            <strong className="inspector-endpoint-name">{delivery.endpoint?.name || 'Endpoint removed'}</strong>
            {delivery.endpoint?.url && <span className="inspector-endpoint-url">{delivery.endpoint.url}</span>}
            <div className="inspector-delivery-meta"><span>{delivery.attemptCount} attempt{delivery.attemptCount === 1 ? '' : 's'}</span><span>Created {formatDate(delivery.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}</span></div>
          </article>)}</div> : <EmptyState title="No deliveries for this event" description="This event did not match any enabled endpoint when it was ingested." />}
        </section>
      </div>}
    </aside>
  </>;
}

export default function Events() {
  const { refreshKey } = useOutletContext();
  const [events, setEvents] = useState([]);
  const [eventTypes, setEventTypes] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, pageSize: 10, total: 0, totalPages: 1 });
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [type, setType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const [selectedEventId, setSelectedEventId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [typesError, setTypesError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const controller = new AbortController();
    eventService.types(controller.signal)
      .then((types) => { if (!controller.signal.aborted) { setEventTypes(types); setTypesError(''); } })
      .catch((requestError) => { if (!controller.signal.aborted) setTypesError(getApiError(requestError)); });
    return () => controller.abort();
  }, [refreshKey]);

  const load = useCallback(async (signal) => {
    setLoading(true); setError('');
    const params = { page, pageSize: 10 };
    if (debouncedSearch) params.search = debouncedSearch;
    if (type) params.type = type;
    if (from) params.from = from;
    if (to) params.to = to;
    try {
      const result = await eventService.list(params, signal);
      if (!signal?.aborted) {
        setEvents(result.events);
        setPagination(result.pagination);
        if (result.pagination.page !== page) setPage(result.pagination.page);
      }
    } catch (requestError) {
      if (!signal?.aborted) setError(getApiError(requestError));
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [page, debouncedSearch, type, from, to]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load, refreshKey]);

  const clearFilters = () => {
    setSearch(''); setDebouncedSearch(''); setType(''); setFrom(''); setTo(''); setPage(1);
  };
  const refresh = async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  };
  const filtersActive = Boolean(search || type || from || to);
  const hasMorePages = pagination.totalPages > 1;

  return <div className="page-stack events-page">
    <div className="page-intro events-page-intro"><div><div className="eyebrow"><span className="eyebrow-line" /> EVENT LOG</div><h1>Events</h1><p>Explore events received by your workspace.</p></div><div className="events-header-actions"><div className="events-total-card"><strong>{pagination.total.toLocaleString()}</strong><span>{filtersActive ? 'matching events' : 'total events'}</span></div><button className="secondary-button events-refresh" onClick={refresh} disabled={refreshing}><RefreshCw size={14} className={refreshing ? 'spin' : ''} />Refresh</button></div></div>

    <section className="panel events-explorer-panel">
      <div className="events-filter-bar">
        <label className="events-search"><Search size={16} /><input aria-label="Search by event ID or event type" placeholder="Search event ID or type…" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /><kbd>⌕</kbd></label>
        <label className="events-filter-select"><span>Event type</span><select aria-label="Filter by event type" value={type} onChange={(event) => { setType(event.target.value); setPage(1); }}><option value="">All event types</option>{eventTypes.map((eventType) => <option key={eventType} value={eventType}>{eventType}</option>)}</select></label>
        <label className="events-date-filter"><CalendarDays size={14} /><span>From</span><input aria-label="From date" type="date" value={from} onChange={(event) => { setFrom(event.target.value); setPage(1); }} /></label>
        <label className="events-date-filter"><CalendarDays size={14} /><span>To</span><input aria-label="To date" type="date" value={to} onChange={(event) => { setTo(event.target.value); setPage(1); }} /></label>
        {filtersActive && <button className="clear-filter-button" onClick={clearFilters}><FilterX size={14} />Clear</button>}
      </div>
      {typesError && <div className="inline-warning events-types-warning"><CircleAlert size={14} /> Event type choices could not be loaded: {typesError}</div>}
      {error && events.length > 0 && <div className="inline-warning events-inline-error"><CircleAlert size={14} /> {error} <button className="text-button" onClick={() => load()}>Retry</button></div>}

      {loading ? <EventTableSkeleton /> : error && events.length === 0 ? <div className="events-load-error"><CircleAlert size={20} /><div><strong>Events couldn’t be loaded</strong><p>{error}</p><button className="primary-button" onClick={() => load()}>Retry</button></div></div> : events.length === 0 ? <EmptyState title={filtersActive ? 'No matching events' : 'No events yet'} description={filtersActive ? 'Try another search term, date range or event type.' : 'Events ingested by this workspace will appear here.'} /> : <>
        <div className="table-scroll events-table-scroll"><table className="data-table events-table"><thead><tr><th>Event ID</th><th>Event type</th><th>Created at</th><th>Deliveries</th><th>Status</th></tr></thead><tbody>{events.map((event) => <tr key={event.eventId} className={`event-table-row ${selectedEventId === event.eventId ? 'event-table-row-selected' : ''}`} onClick={() => setSelectedEventId(event.eventId)} onKeyDown={(keyEvent) => { if (keyEvent.key === 'Enter' || keyEvent.key === ' ') { keyEvent.preventDefault(); setSelectedEventId(event.eventId); } }} tabIndex={0} aria-label={`Open event ${event.eventId}`}>
          <td><button className="event-id-link" onClick={(clickEvent) => { clickEvent.stopPropagation(); setSelectedEventId(event.eventId); }}>{event.eventId}</button></td><td><span className="event-type-cell">{event.type}</span></td><td className="muted-cell">{formatDate(event.createdAt, { dateStyle: 'medium', timeStyle: 'short' })}</td><td>{event.deliveryCount}</td><td><StatusBadge status={event.status} /></td>
        </tr>)}</tbody></table></div>
        <div className="events-pagination"><span>Showing <strong>{pagination.total ? (pagination.page - 1) * pagination.pageSize + 1 : 0}–{Math.min(pagination.page * pagination.pageSize, pagination.total)}</strong> of <strong>{pagination.total.toLocaleString()}</strong> events</span><div className="pagination-controls"><button aria-label="Previous page" disabled={pagination.page <= 1 || loading} onClick={() => setPage((current) => Math.max(1, current - 1))}><ChevronLeft size={15} />Previous</button><span>Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong></span><button aria-label="Next page" disabled={!hasMorePages || pagination.page >= pagination.totalPages || loading} onClick={() => setPage((current) => current + 1)}>Next<ChevronRight size={15} /></button></div></div>
      </>}
    </section>
    {selectedEventId && <EventInspector eventId={selectedEventId} onClose={() => setSelectedEventId(null)} />}
  </div>;
}
