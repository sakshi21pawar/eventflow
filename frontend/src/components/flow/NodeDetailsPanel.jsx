import { ArrowUpRight, CircleHelp, Copy, KeyRound, LockKeyhole, X } from 'lucide-react';
import { useState } from 'react';
import StatusBadge from '../common/StatusBadge.jsx';

function DetailRow({ label, value, mono = false }) {
  return <div className="detail-row"><span>{label}</span><strong className={mono ? 'mono-cell' : ''}>{value ?? '—'}</strong></div>;
}

export default function NodeDetailsPanel({ node, flow, overview, onClose }) {
  const [copied, setCopied] = useState(false);
  if (!node) return <aside className="node-details-panel node-details-empty"><div className="details-empty-icon"><CircleHelp size={20} /></div><strong>Explore the pipeline</strong><p>Select a node to inspect its live workspace information and role in the delivery flow.</p><div className="details-hint"><span>CLICK ANY NODE</span><ArrowUpRight size={14} /></div></aside>;

  const copyRoute = async () => {
    try { await navigator.clipboard.writeText(flow?.producer?.eventIngestionRoute || 'POST /api/v1/events'); setCopied(true); setTimeout(() => setCopied(false), 1400); } catch { setCopied(false); }
  };

  let body;
  if (node.id === 'producer') {
    body = <>
      <p className="detail-description">Your application authenticates with a workspace API key, then submits JSON events to the ingestion endpoint.</p>
      <div className="detail-callout"><LockKeyhole size={15} /><span>Raw API keys are never shown here. Only stored names and identifying prefixes are available.</span></div>
      <div className="detail-section-title">INGESTION</div><div className="detail-code-row"><code>{flow?.producer?.eventIngestionRoute || 'POST /api/v1/events'}</code><button onClick={copyRoute} title="Copy route">{copied ? 'Copied' : <Copy size={14} />}</button></div>
      <DetailRow label="Authentication" value="API key" />
      <div className="detail-section-title">WORKSPACE KEYS <span>{flow?.producer?.apiKeys?.length || 0}</span></div>
      {flow?.producer?.apiKeys?.length ? flow.producer.apiKeys.map((key) => <div className="flow-key-row" key={key.id}><KeyRound size={14} /><div><strong>{key.name}</strong><code>{key.prefix}…</code></div></div>) : <div className="details-no-data">No API keys are configured.</div>}
    </>;
  } else if (node.id === 'api') {
    body = <>
      <p className="detail-description">The API authenticates the producer, validates the event shape, and deduplicates requests that reuse an idempotency key.</p>
      <DetailRow label="Route" value="POST /api/v1/events" mono />
      <DetailRow label="Authentication" value="API key, workspace scoped" />
      <DetailRow label="Idempotency" value="Idempotency-Key header" />
      <DetailRow label="Accepted response" value="202 Accepted" />
      <div className="detail-callout detail-callout-blue"><LockKeyhole size={15} /><span>Requests without an idempotency key remain supported.</span></div>
    </>;
  } else if (node.id === 'database') {
    body = <>
      <p className="detail-description">MongoDB is the source of truth for events, deliveries, endpoint configuration and individual attempt history.</p>
      <DetailRow label="Events stored" value={overview?.stats?.totalEvents ?? 0} />
      <DetailRow label="Deliveries stored" value={flow?.persistence?.totalDeliveries ?? 0} />
      <DetailRow label="Successful" value={flow?.persistence?.deliveryStatuses?.success ?? 0} />
      <DetailRow label="Failed permanently" value={flow?.persistence?.deliveryStatuses?.failed_permanent ?? 0} />
      <div className="detail-collection-list"><span>Event</span><span>Delivery</span><span>DeliveryAttempt</span></div>
    </>;
  } else if (node.id === 'queue') {
    body = <>
      <p className="detail-description">BullMQ stores delivery jobs in Redis. The worker reads the existing job payload and loads current records from MongoDB.</p>
      <DetailRow label="Queue" value={flow?.queue?.name || 'webhook-delivery'} mono />
      {flow?.queue?.available ? <><DetailRow label="Waiting" value={flow.queue.counts?.waiting ?? 0} /><DetailRow label="Active" value={flow.queue.counts?.active ?? 0} /><DetailRow label="Delayed retries" value={flow.queue.counts?.delayed ?? 0} /><DetailRow label="Failed jobs" value={flow.queue.counts?.failed ?? 0} /></> : <div className="details-no-data">Workspace-scoped queue counts are unavailable because queue jobs do not include workspace metadata.</div>}
      <div className="detail-callout detail-callout-blue"><CircleHelp size={15} /><span>Automatic retries use four attempts with exponential backoff.</span></div>
    </>;
  } else if (node.id === 'worker') {
    body = <>
      <p className="detail-description">The background worker performs signed HTTP delivery attempts and records each response or network error.</p>
      <DetailRow label="Worker health" value="Not instrumented" />
      <DetailRow label="Deliveries processing" value={flow?.worker?.processingDeliveries ?? 0} />
      <DetailRow label="Last activity" value={overview?.recentDeliveries?.[0] ? new Date(overview.recentDeliveries[0].updatedAt).toLocaleString() : 'No delivery activity'} />
      <div className="detail-callout"><CircleHelp size={15} /><span>The API does not expose a worker heartbeat, so the dashboard does not guess whether the process is online.</span></div>
      <div className="detail-section-title">LATEST DELIVERY ATTEMPTS</div>
      {(overview?.recentDeliveries || []).slice(0, 4).map((delivery) => <div className="flow-attempt-row" key={delivery.deliveryId}><span className="flow-attempt-dot" /><span>{delivery.endpoint?.name || 'Endpoint'} · attempt {delivery.attemptCount}</span><StatusBadge status={delivery.status} /></div>)}
    </>;
  } else if (node.id === 'receiver') {
    body = <>
      <p className="detail-description">Enabled endpoints receive matching event types. Secrets are omitted from this view.</p>
      <div className="detail-section-title">CONFIGURED ENDPOINTS <span>{flow?.endpointCount ?? 0}</span></div>
      {overview?.endpoints?.length ? overview.endpoints.map((endpoint) => <div className="flow-endpoint-row" key={endpoint.id}><div className="flow-endpoint-head"><strong>{endpoint.name}</strong><StatusBadge status={endpoint.enabled ? 'enabled' : 'disabled'} /></div><code>{endpoint.url}</code><span>{endpoint.subscribedEvents.join(', ')}</span></div>) : <div className="details-no-data">No endpoints are configured for this workspace.</div>}
    </>;
  } else if (node.id === 'delivered') {
    body = <><p className="detail-description">A 2xx HTTP response completes a delivery successfully.</p><DetailRow label="Successful deliveries" value={overview?.stats?.successful ?? 0} /><DetailRow label="Success rate" value={overview?.stats?.successRate == null ? '—' : `${overview.stats.successRate}%`} /></>;
  } else if (node.id === 'retry') {
    body = <><p className="detail-description">Non-2xx responses and request failures are recorded and retried by BullMQ.</p><DetailRow label="Failed deliveries" value={overview?.stats?.failed ?? 0} /><DetailRow label="Retry schedule" value="~2s · ~4s · ~8s" /><DetailRow label="Maximum attempts" value="4 total" /></>;
  } else {
    body = <><p className="detail-description">A delivery becomes permanently failed after all automatic attempts have been exhausted.</p><DetailRow label="Permanently failed" value={flow?.persistence?.deliveryStatuses?.failed_permanent ?? 0} /><DetailRow label="Manual replay" value="Available for failed deliveries" /></>;
  }

  return <aside className="node-details-panel">
    <div className="details-panel-header"><div><span className="card-eyebrow">NODE DETAILS</span><h3>{node.data.title}</h3></div><button className="icon-button details-close" aria-label="Close details" onClick={onClose}><X size={16} /></button></div>
    <div className="details-panel-content">{body}</div>
    <div className="details-panel-footer"><span>LIVE WORKSPACE DATA</span><span className="live-indicator" /></div>
  </aside>;
}
