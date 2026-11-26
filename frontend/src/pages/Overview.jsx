import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Activity, ArrowDownRight, ArrowRight, ArrowUpRight, CheckCircle2, CircleAlert, Clock3, Radio, RotateCcw, Webhook, Zap } from 'lucide-react';
import LoadingState from '../components/common/LoadingState.jsx';
import EmptyState from '../components/common/EmptyState.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import { dashboardService } from '../services/dashboard.service.js';
import { getApiError } from '../services/api.js';

const number = (value = 0) => new Intl.NumberFormat().format(value);
const shortDate = (value) => value ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(value)) : '—';
const dateTime = (value) => value ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(value)) : '—';

function CardHeading({ eyebrow, title, action }) {
  return <div className="card-heading"><div><span className="card-eyebrow">{eyebrow}</span><h3>{title}</h3></div>{action}</div>;
}

function EventVolumeChart({ rows }) {
  const max = Math.max(1, ...rows.map((row) => row.count));
  const points = rows.map((row, index) => {
    const x = rows.length > 1 ? 8 + (index / (rows.length - 1)) * 284 : 150;
    const y = 88 - (row.count / max) * 66;
    return [x, y];
  });
  const line = points.map(([x, y], index) => `${index ? 'L' : 'M'} ${x} ${y}`).join(' ');
  const area = `${line} L 292 96 L 8 96 Z`;
  return (
    <div className="event-chart-wrap">
      {rows.every((row) => row.count === 0) ? <EmptyState title="No event volume yet" description="Event traffic from the last seven days will appear here." /> : (
        <>
          <div className="chart-summary"><strong>{number(rows.reduce((sum, row) => sum + row.count, 0))}</strong><span>events in the last 7 days</span><span className="chart-change-neutral"><Activity size={13} /> Live data</span></div>
          <svg className="line-chart" viewBox="0 0 300 104" role="img" aria-label="Events received by day over the last seven days">
            <defs><linearGradient id="event-fill" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#4f7fb7" stopOpacity=".18" /><stop offset="100%" stopColor="#4f7fb7" stopOpacity="0" /></linearGradient></defs>
            {[22, 48, 74, 96].map((y) => <line key={y} x1="8" x2="292" y1={y} y2={y} className="chart-gridline" />)}
            <path d={area} fill="url(#event-fill)" />
            {points.length > 1 && <path d={line} className="chart-line" />}
            {points.map(([x, y], index) => <circle key={rows[index].date} cx={x} cy={y} r="3.5" className="chart-point"><title>{`${rows[index].date}: ${rows[index].count} events`}</title></circle>)}
          </svg>
          <div className="chart-axis-labels">{rows.filter((_, index) => index % 2 === 0 || index === rows.length - 1).map((row) => <span key={row.date}>{shortDate(row.date)}</span>)}</div>
        </>
      )}
    </div>
  );
}

function DeliveryChart({ rows }) {
  const max = Math.max(1, ...rows.map((row) => row.successful + row.failed + row.pending));
  if (!rows.some((row) => row.successful + row.failed + row.pending > 0)) return <EmptyState title="No deliveries in this period" description="Delivery outcomes will appear after an event matches an endpoint." />;
  return <div className="delivery-chart">
    <div className="delivery-legend"><span><i className="legend-success" />Successful</span><span><i className="legend-failed" />Failed</span><span><i className="legend-pending" />Pending</span></div>
    <div className="stacked-bars">{rows.map((row) => {
      const total = row.successful + row.failed + row.pending;
      return <div className="bar-column" key={row.date} title={`${row.date} · ${total} deliveries`}>
        <div className="bar-stack" style={{ height: `${Math.max(total ? 8 : 0, total / max * 110)}px` }}>
          <span className="bar-segment bar-success" style={{ height: `${total ? row.successful / total * 100 : 0}%` }} />
          <span className="bar-segment bar-failed" style={{ height: `${total ? row.failed / total * 100 : 0}%` }} />
          <span className="bar-segment bar-pending" style={{ height: `${total ? row.pending / total * 100 : 0}%` }} />
        </div><span className="bar-date">{shortDate(row.date)}</span>
      </div>;
    })}</div>
  </div>;
}

function MetricCard({ label, value, detail, icon: Icon, tone }) {
  return <article className="metric-card"><div className={`metric-icon metric-${tone}`}><Icon size={17} /></div><div className="metric-label">{label}</div><div className="metric-value">{value}</div><div className="metric-detail">{detail}</div></article>;
}

export default function Overview() {
  const { refreshKey } = useOutletContext();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setData(await dashboardService.overview()); }
    catch (requestError) { setError(getApiError(requestError)); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load, refreshKey]);

  if (loading && !data) return <LoadingState label="Loading workspace overview…" />;
  if (error && !data) return <div className="page-error"><CircleAlert size={20} /><div><strong>Couldn’t load overview</strong><p>{error}</p><button className="text-button" onClick={load}>Try again</button></div></div>;
  const stats = data?.stats || {};

  return <div className="page-stack">
    <div className="page-intro"><div><div className="eyebrow"><span className="eyebrow-line" /> WORKSPACE PULSE</div><h1>Good to have you back.</h1><p>Your event infrastructure at a glance. Metrics reflect persisted workspace data.</p></div><div className="intro-meta"><span className="live-indicator" /> Updated just now</div></div>
    {error && <div className="inline-warning"><CircleAlert size={15} /> Refresh failed: {error}</div>}

    <section className="metrics-grid" aria-label="Workspace metrics">
      <MetricCard label="Total events" value={number(stats.totalEvents)} detail="All-time in this workspace" icon={Radio} tone="blue" />
      <MetricCard label="Successful deliveries" value={number(stats.successful)} detail={`${stats.successRate == null ? '—' : `${stats.successRate}%`} delivery success rate`} icon={CheckCircle2} tone="green" />
      <MetricCard label="Pending deliveries" value={number(stats.pending)} detail="Waiting or processing" icon={Clock3} tone="amber" />
      <MetricCard label="Failed deliveries" value={number(stats.failed)} detail="Includes exhausted retries" icon={CircleAlert} tone="red" />
      <MetricCard label="Success rate" value={stats.successRate == null ? '—' : `${stats.successRate}%`} detail={`${number(stats.total)} total deliveries`} icon={Zap} tone="slate" />
    </section>

    <section className="chart-grid">
      <article className="panel chart-panel"><CardHeading eyebrow="INGESTION" title="Event volume" action={<span className="period-pill">Last 7 days <ArrowDownRight size={13} /></span>} /><EventVolumeChart rows={data?.eventVolume || []} /></article>
      <article className="panel chart-panel"><CardHeading eyebrow="DELIVERY OUTCOMES" title="Delivery activity" action={<span className="period-pill">By created date</span>} /><DeliveryChart rows={data?.deliveryVolume || []} /></article>
    </section>

    <section className="overview-bottom-grid">
      <article className="panel"><CardHeading eyebrow="LATEST INGESTION" title="Recent events" action={<span className="subtle-count">{data?.recentEvents?.length || 0} shown</span>} />
        {data?.recentEvents?.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Event</th><th>Type</th><th>Deliveries</th><th>Received</th></tr></thead><tbody>{data.recentEvents.map((event) => <tr key={event.eventId}><td className="mono-cell">{event.eventId}</td><td><span className="event-type-cell">{event.type}</span></td><td>{event.deliveryCount}</td><td className="muted-cell">{dateTime(event.createdAt)}</td></tr>)}</tbody></table></div> : <EmptyState title="No events yet" description="Ingest your first event to see it in this activity feed." />}
      </article>
      <article className="panel"><CardHeading eyebrow="DELIVERY HEALTH" title="Endpoint summary" action={<span className="subtle-count">{data?.endpoints?.length || 0} endpoints</span>} />
        {data?.endpoints?.length ? <div className="endpoint-health-list">{data.endpoints.slice(0, 5).map((endpoint) => <div className="endpoint-health-row" key={endpoint.id}><span className={`endpoint-health-dot ${endpoint.enabled ? 'is-enabled' : ''}`} /><div className="endpoint-health-main"><strong>{endpoint.name}</strong><span>{endpoint.enabled ? `${number(endpoint.successful)} successful · ${number(endpoint.failed)} failed` : 'Endpoint disabled'}</span></div><div className="endpoint-health-rate">{endpoint.successRate == null ? '—' : `${endpoint.successRate}%`}<span>{endpoint.deliveryCount ? 'success' : 'no deliveries'}</span></div></div>)}</div> : <EmptyState title="No endpoints configured" description="Create an endpoint to start receiving matching event deliveries." />}
      </article>
    </section>

    <section className="panel recent-delivery-panel"><CardHeading eyebrow="LATEST ATTEMPTS" title="Recent delivery activity" action={<span className="activity-hint"><RotateCcw size={13} /> Retry history is preserved</span>} />
      {data?.recentDeliveries?.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Delivery</th><th>Destination</th><th>Status</th><th>Attempts</th><th>HTTP</th><th>Updated</th></tr></thead><tbody>{data.recentDeliveries.map((delivery) => <tr key={delivery.deliveryId}><td className="mono-cell">{String(delivery.deliveryId).slice(-12)}</td><td>{delivery.endpoint?.name || 'Endpoint removed'}</td><td><StatusBadge status={delivery.status} /></td><td>{delivery.attemptCount}</td><td className="muted-cell">{delivery.httpStatusCode || '—'}</td><td className="muted-cell">{dateTime(delivery.updatedAt)}</td></tr>)}</tbody></table></div> : <EmptyState title="No delivery activity" description="Delivery attempts will appear here when an event matches an enabled endpoint." />}
    </section>
    <div className="overview-footnote"><ArrowUpRight size={14} /> Activity and charts are computed from this workspace’s saved events and deliveries.</div>
  </div>;
}
