import { useCallback, useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { ArrowRight, CircleAlert, GitBranch, RefreshCw, ShieldCheck } from 'lucide-react';
import LoadingState from '../components/common/LoadingState.jsx';
import EventFlowCanvas from '../components/flow/EventFlowCanvas.jsx';
import NodeDetailsPanel from '../components/flow/NodeDetailsPanel.jsx';
import { dashboardService } from '../services/dashboard.service.js';
import { getApiError } from '../services/api.js';

export default function EventFlow() {
  const { refreshKey } = useOutletContext();
  const [flowData, setFlowData] = useState(null);
  const [overview, setOverview] = useState(null);
  const [selectedNode, setSelectedNode] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [flow, snapshot] = await Promise.all([dashboardService.eventFlow(), dashboardService.overview()]);
      setFlowData(flow); setOverview(snapshot);
    } catch (requestError) { setError(getApiError(requestError)); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load, refreshKey]);

  if (loading && !flowData) return <LoadingState label="Loading live event flow…" />;
  if (error && !flowData) return <div className="page-error"><CircleAlert size={20} /><div><strong>Couldn’t load event flow</strong><p>{error}</p><button className="text-button" onClick={load}>Try again</button></div></div>;

  return <div className="page-stack event-flow-page">
    <div className="page-intro flow-page-intro"><div><div className="eyebrow"><span className="eyebrow-line" /> SYSTEM MAP</div><h1>Follow the event.</h1><p>Explore how a producer request moves through authentication, persistence, queues and delivery.</p></div><button className="secondary-button flow-refresh" onClick={load} disabled={loading}><RefreshCw size={15} className={loading ? 'spin' : ''} /> Refresh map</button></div>
    {error && <div className="inline-warning"><CircleAlert size={15} /> Refresh failed: {error}</div>}
    <div className="flow-overview-strip">
      <div className="flow-strip-item"><span className="flow-strip-icon"><GitBranch size={16} /></span><div><span>EVENTS</span><strong>{flowData?.persistence?.totalEvents ?? 0}</strong></div></div>
      <div className="flow-strip-divider" />
      <div className="flow-strip-item"><span className="flow-strip-icon"><ShieldCheck size={16} /></span><div><span>ENDPOINTS</span><strong>{flowData?.endpointCount ?? 0}</strong></div></div>
      <div className="flow-strip-divider" />
      <div className="flow-strip-item"><span className="flow-strip-icon"><RefreshCw size={16} /></span><div><span>PROCESSING</span><strong>{flowData?.worker?.processingDeliveries ?? 0}</strong></div></div>
      <div className="flow-strip-spacer" />
      <div className="flow-strip-workspace"><span className="live-indicator" />{flowData?.workspace?.name || 'Workspace'}<ArrowRight size={14} /></div>
    </div>
    <div className="event-flow-workspace">
      <EventFlowCanvas flowData={flowData} overview={overview} onSelect={setSelectedNode} />
      <NodeDetailsPanel node={selectedNode} flow={flowData} overview={overview} onClose={() => setSelectedNode(null)} />
    </div>
    <div className="flow-page-footnote"><ShieldCheck size={14} /><span>Secrets are never included in the flow API. Workspace event and delivery metrics use live persisted records.</span><span className="worker-health-note">Worker heartbeat: not instrumented</span></div>
  </div>;
}
