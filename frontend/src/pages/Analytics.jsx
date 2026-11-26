import { useCallback, useEffect, useMemo, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Activity, AlertCircle, BarChart3, CalendarDays, CheckCircle2, Clock3, RefreshCw, RotateCcw, TrendingUp, XCircle } from 'lucide-react';
import EmptyState from '../components/common/EmptyState.jsx';
import StatusBadge from '../components/common/StatusBadge.jsx';
import { getApiError } from '../services/api.js';
import { analyticsService } from '../services/analytics.service.js';

const number = (value) => Number(value || 0).toLocaleString();
const percent = (value) => value == null ? '—' : `${value.toFixed(1)}%`;
const formatUtc = (value) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }).format(new Date(value));

const bucketLabel = (date, hourly) => new Intl.DateTimeFormat(undefined, hourly
  ? { month: 'short', day: 'numeric', hour: 'numeric', timeZone: 'UTC' }
  : { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(date));

function AnalyticsSkeleton() {
  return <div className="analytics-loading" aria-label="Loading analytics"><div className="analytics-loading-cards">{Array.from({ length: 6 }, (_, i) => <i key={i} />)}</div><div className="analytics-loading-chart" /><div className="analytics-loading-chart" /></div>;
}

function EventVolumeChart({ rows, hourly }) {
  if (!rows.length || rows.every((row) => row.count === 0)) return <div className="analytics-chart-empty"><EmptyState title="No events in this range" description="Event volume will appear when this workspace receives events during the selected period." /></div>;
  const width = 760; const height = 250; const left = 42; const right = 16; const top = 18; const bottom = 37;
  const max = Math.max(1, ...rows.map((row) => row.count));
  const plotWidth = width - left - right; const plotHeight = height - top - bottom;
  const points = rows.map((row, index) => ({
    x: rows.length === 1 ? left + plotWidth / 2 : left + (index / (rows.length - 1)) * plotWidth,
    y: top + plotHeight - (row.count / max) * plotHeight,
    ...row,
  }));
  const line = points.map((point, index) => `${index ? 'L' : 'M'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(' ');
  const area = `${line} L ${points.at(-1).x.toFixed(1)} ${top + plotHeight} L ${points[0].x.toFixed(1)} ${top + plotHeight} Z`;
  const yTicks = [0, Math.ceil(max / 2), max].filter((value, index, list) => list.indexOf(value) === index);
  const labelCount = Math.min(rows.length, 6);
  const xIndexes = Array.from({ length: labelCount }, (_, index) => Math.round(index * (rows.length - 1) / Math.max(1, labelCount - 1)));
  return <div className="analytics-line-wrap"><svg className="analytics-line-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Workspace events received over time">
    {yTicks.map((tick) => { const y = top + plotHeight - (tick / max) * plotHeight; return <g key={tick}><line x1={left} x2={width - right} y1={y} y2={y} className="analytics-grid-line" /><text x={left - 8} y={y + 3} textAnchor="end" className="analytics-axis-text">{number(tick)}</text></g>; })}
    <path d={area} className="analytics-area-fill" /><path d={line} className="analytics-volume-line" />
    {points.map((point) => <circle key={point.date} cx={point.x} cy={point.y} r="3.2" className="analytics-volume-dot"><title>{`${bucketLabel(point.date, hourly)} · ${number(point.count)} events`}</title></circle>)}
    {xIndexes.map((index) => <text key={rows[index].date} x={points[index].x} y={height - 9} textAnchor="middle" className="analytics-axis-text">{bucketLabel(rows[index].date, hourly)}</text>)}
  </svg></div>;
}

function DeliveryPerformanceChart({ rows, hourly }) {
  const series = [
    { key: 'successful', label: 'Successful', className: 'performance-success' },
    { key: 'failed', label: 'Failed', className: 'performance-failed' },
    { key: 'permanentlyFailed', label: 'Permanently failed', className: 'performance-permanent' },
  ];
  const max = Math.max(1, ...rows.map((row) => series.reduce((sum, item) => sum + row[item.key], 0)));
  if (!rows.length || max === 1 && rows.every((row) => series.every((item) => row[item.key] === 0))) return <div className="analytics-chart-empty"><EmptyState title="No completed delivery outcomes" description="Delivery status distribution will appear when deliveries are processed in this range." /></div>;
  const labels = rows.length <= 8 ? rows : rows.filter((_, index) => index % Math.ceil(rows.length / 6) === 0 || index === rows.length - 1);
  return <div className="analytics-performance-wrap"><div className="analytics-chart-legend">{series.map((item) => <span key={item.key}><i className={item.className} />{item.label}</span>)}</div><div className="analytics-performance-chart" role="img" aria-label="Delivery status counts over time">{rows.map((row) => {
    const total = series.reduce((sum, item) => sum + row[item.key], 0);
    const totalHeight = total ? Math.max(3, (total / max) * 164) : 0;
    return <div className="analytics-performance-column" key={row.date} title={`${bucketLabel(row.date, hourly)} · ${series.map((item) => `${item.label}: ${row[item.key]}`).join(' · ')}`}><div className="analytics-performance-stack" style={{ height: `${totalHeight}px` }}>{series.map((item) => row[item.key] ? <i key={item.key} className={item.className} style={{ height: `${(row[item.key] / total) * 100}%` }} /> : null)}</div></div>;
  })}</div><div className="analytics-performance-labels">{labels.map((row) => <span key={row.date}>{bucketLabel(row.date, hourly)}</span>)}</div></div>;
}

export default function Analytics() {
  const { refreshKey } = useOutletContext();
  const [range, setRange] = useState('7d');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  const params = useMemo(() => ({ range, ...(range === 'custom' ? { from, to } : {}) }), [range, from, to]);
  const load = useCallback(async (signal) => {
    if (range === 'custom' && (!from || !to)) {
      setData(null);
      setError('Choose both a start date and an end date for the custom range.');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const result = await analyticsService.get(params, signal);
      if (!signal?.aborted) setData(result);
    } catch (requestError) {
      if (!signal?.aborted) {
        setData(null);
        setError(getApiError(requestError));
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [params, range, from, to]);

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal);
    return () => controller.abort();
  }, [load, refreshKey, reloadKey]);

  const refresh = async () => {
    setRefreshing(true);
    try { await load(); } finally { setRefreshing(false); }
  };

  const summary = data?.summary;
  const hourly = data?.range.granularity === 'hour';
  const cards = [
    { label: 'Events received', value: summary?.totalEvents, icon: Activity, tone: 'blue' },
    { label: 'Total deliveries', value: summary?.totalDeliveries, icon: BarChart3, tone: 'slate' },
    { label: 'Successful', value: summary?.successfulDeliveries, icon: CheckCircle2, tone: 'green' },
    { label: 'Failed', value: summary?.failedDeliveries, icon: AlertCircle, tone: 'red' },
    { label: 'Permanently failed', value: summary?.permanentlyFailedDeliveries, icon: XCircle, tone: 'red' },
    { label: 'Success rate', value: summary ? percent(summary.successRate) : '—', icon: TrendingUp, tone: 'blue', isPercent: true },
  ];
  const rangeLabel = data ? `${formatUtc(data.range.from)} – ${formatUtc(data.range.to)} UTC` : '';

  return <div className="page-stack analytics-page">
    <div className="page-intro analytics-page-intro"><div><div className="eyebrow"><span className="eyebrow-line" /> WORKSPACE INSIGHTS</div><h1>Analytics</h1><p>Understand event volume and webhook delivery performance.</p></div><div className="analytics-header-actions"><label className="analytics-range-select"><CalendarDays size={14} /><span>Period</span><select aria-label="Select analytics date range" value={range} onChange={(event) => setRange(event.target.value)}><option value="24h">Last 24 hours</option><option value="7d">Last 7 days</option><option value="30d">Last 30 days</option><option value="custom">Custom range</option></select></label><button className="secondary-button events-refresh" onClick={refresh} disabled={refreshing}><RefreshCw size={14} className={refreshing ? 'spin' : ''} />Refresh</button></div></div>
    {range === 'custom' && <div className="analytics-custom-range"><label><span>From</span><input aria-label="Custom range start date" type="date" value={from} max={to || undefined} onChange={(event) => setFrom(event.target.value)} /></label><label><span>To</span><input aria-label="Custom range end date" type="date" min={from || undefined} value={to} onChange={(event) => setTo(event.target.value)} /></label><span className="analytics-range-hint">UTC calendar dates · maximum 90 days</span></div>}
    {error && <div className="analytics-error" role="alert"><CircleAlert size={15} /><span>{error}</span>{range !== 'custom' && <button className="text-button" onClick={() => setReloadKey((current) => current + 1)}>Retry</button>}</div>}
    {loading ? <AnalyticsSkeleton /> : data && <>
      <div className="analytics-result-meta"><span className="live-indicator" />Results for <strong>{range === 'custom' ? `${from} through ${to} (UTC)` : range === '24h' ? 'the last 24 hourly buckets' : range === '7d' ? 'the last 7 UTC calendar days' : 'the last 30 UTC calendar days'}</strong><span className="analytics-rate-note">Success rate excludes pending and processing deliveries.</span></div>
      <section className="analytics-summary-grid" aria-label="Analytics summary">{cards.map(({ label, value, icon: Icon, tone, isPercent }) => <article className="analytics-summary-card" key={label}><span className={`analytics-summary-icon metric-${tone}`}><Icon size={16} /></span><span className="analytics-summary-label">{label}</span><strong>{loading ? '—' : isPercent ? value : number(value)}</strong></article>)}</section>

      <section className="analytics-chart-grid">
        <article className="panel analytics-chart-panel"><div className="analytics-panel-heading"><div><span className="card-eyebrow">INGESTION</span><h2>Event volume</h2><p>Events grouped by {hourly ? 'hour' : 'day'} using their creation time.</p></div><span className="analytics-panel-total">{number(summary?.totalEvents)} events</span></div><EventVolumeChart rows={data.eventVolume} hourly={hourly} /></article>
        <article className="panel analytics-chart-panel"><div className="analytics-panel-heading"><div><span className="card-eyebrow">DELIVERY OUTCOMES</span><h2>Delivery performance</h2><p>Current outcomes by delivery creation time; pending and processing are omitted.</p></div><span className="analytics-panel-total">{number(summary?.totalDeliveries)} deliveries</span></div><DeliveryPerformanceChart rows={data.deliveryPerformance} hourly={hourly} /></article>
      </section>

      <section className="analytics-retry-grid"><article className="panel analytics-retry-panel"><div className="analytics-section-heading"><div><span className="card-eyebrow">RETRY ACTIVITY</span><h2>Delivery attempts</h2></div><RotateCcw size={16} /></div><div className="analytics-retry-metrics"><div><span>Total attempts</span><strong>{number(data.retries.totalAttempts)}</strong></div><div><span>Deliveries retried</span><strong>{number(data.retries.deliveriesRequiringRetries)}</strong></div><div><span>Average attempts / delivery</span><strong>{data.retries.averageAttemptsPerDelivery == null ? '—' : data.retries.averageAttemptsPerDelivery.toFixed(2)}</strong></div></div><div className="analytics-attempt-outcomes"><span><i className="performance-success" />Successful attempts <strong>{number(data.retries.successfulAttempts)}</strong></span><span><i className="performance-failed" />Failed attempts <strong>{number(data.retries.failedAttempts)}</strong></span></div><p className="analytics-definition">Attempts are grouped by started time and joined to deliveries in this workspace. Average is attempts divided by deliveries with at least one attempt in range.</p></article>

      <article className="panel analytics-endpoints-panel"><div className="analytics-section-heading"><div><span className="card-eyebrow">DESTINATION COMPARISON</span><h2>Endpoint performance</h2></div><span className="analytics-panel-total">{data.endpoints.length} endpoints</span></div>{data.endpoints.length ? <div className="table-scroll analytics-endpoint-scroll"><table className="data-table analytics-endpoint-table"><thead><tr><th>Endpoint</th><th>Total deliveries</th><th>Successful</th><th>Failed</th><th>Success rate</th></tr></thead><tbody>{data.endpoints.map((endpoint) => <tr key={endpoint.id}><td><div className="analytics-endpoint-name"><strong>{endpoint.name}</strong><StatusBadge status={endpoint.enabled ? 'enabled' : 'disabled'} /></div></td><td>{number(endpoint.totalDeliveries)}</td><td className="analytics-success-text">{number(endpoint.successfulDeliveries)}</td><td className="analytics-failure-text">{number(endpoint.failedDeliveries)}{endpoint.permanentlyFailedDeliveries > 0 && <small>{number(endpoint.permanentlyFailedDeliveries)} permanent</small>}</td><td><span className="analytics-rate">{percent(endpoint.successRate)}</span><div className="analytics-rate-track"><i style={{ width: `${endpoint.successRate ?? 0}%` }} /></div></td></tr>)}</tbody></table></div> : <EmptyState title="No endpoints configured" description="Endpoint performance will appear after a destination is added to this workspace." />}<p className="analytics-definition">Endpoint failure totals include retryable and permanently failed deliveries. Success rate uses completed deliveries only.</p></article></section>
      <div className="analytics-footnote"><Clock3 size={14} />Reporting window: {rangeLabel}. All buckets and custom dates use UTC.</div>
    </>}
  </div>;
}
