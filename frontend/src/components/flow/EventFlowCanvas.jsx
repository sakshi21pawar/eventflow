import { useCallback, useMemo } from 'react';
import { Background, BackgroundVariant, MarkerType, ReactFlow, ReactFlowProvider, useReactFlow } from '@xyflow/react';
import { Crosshair, Maximize2, Minus, Plus, RotateCcw } from 'lucide-react';
import FlowNode from './FlowNode.jsx';

const nodeTypes = { flowNode: FlowNode };

function CanvasControls() {
  const flow = useReactFlow();
  return <div className="canvas-toolbar">
    <button onClick={() => flow.zoomIn()} aria-label="Zoom in"><Plus size={15} /></button>
    <button onClick={() => flow.zoomOut()} aria-label="Zoom out"><Minus size={15} /></button>
    <span />
    <button onClick={() => flow.fitView({ padding: 0.17, duration: 250 })} aria-label="Fit diagram"><Maximize2 size={14} /></button>
    <button onClick={() => flow.setViewport({ x: 0, y: 0, zoom: 0.78 }, { duration: 250 })} aria-label="Reset diagram"><Crosshair size={15} /></button>
  </div>;
}

function Canvas({ flowData, overview, onSelect }) {
  const metrics = useMemo(() => {
    const status = flowData?.persistence?.deliveryStatuses || {};
    const keys = flowData?.producer?.apiKeys || [];
    const counts = flowData?.queue?.counts;
    return { status, keys, counts };
  }, [flowData]);

  const nodes = useMemo(() => [
    { id: 'producer', type: 'flowNode', position: { x: 0, y: 140 }, data: { title: 'PaymentApp', subtitle: 'Event producer', icon: 'producer', tone: 'blue', state: metrics.keys.length ? 'good' : 'neutral', stateLabel: metrics.keys.length ? `${metrics.keys.length} key${metrics.keys.length === 1 ? '' : 's'}` : 'No keys', metric: 'POST /api/v1/events' } },
    { id: 'api', type: 'flowNode', position: { x: 255, y: 140 }, data: { title: 'EventFlow API', subtitle: 'Auth · validate · dedupe', icon: 'api', tone: 'blue', state: 'good', stateLabel: 'Protected', metric: 'API key + idempotency' } },
    { id: 'database', type: 'flowNode', position: { x: 510, y: 140 }, data: { title: 'MongoDB', subtitle: 'Events · deliveries · attempts', icon: 'database', tone: 'slate', state: 'good', stateLabel: 'Source of truth', metric: `${overview?.stats?.totalEvents || 0} events` } },
    { id: 'queue', type: 'flowNode', position: { x: 765, y: 140 }, data: { title: 'Redis + BullMQ', subtitle: flowData?.queue?.name || 'webhook-delivery', icon: 'queue', tone: 'amber', state: flowData?.queue?.available ? 'good' : 'unknown', stateLabel: flowData?.queue?.available ? `${metrics.counts?.waiting ?? 0} waiting` : 'Counts unavailable', metric: flowData?.queue?.available ? `${metrics.counts?.active ?? 0} active` : 'Metrics not workspace-scoped' } },
    { id: 'worker', type: 'flowNode', position: { x: 1020, y: 140 }, data: { title: 'Background Worker', subtitle: 'Sign · send · record', icon: 'worker', tone: 'slate', state: 'unknown', stateLabel: 'Health unknown', metric: `${flowData?.worker?.processingDeliveries ?? 0} processing` } },
    { id: 'receiver', type: 'flowNode', position: { x: 1275, y: 140 }, data: { title: 'Inventory App', subtitle: 'Configured receiver', icon: 'receiver', tone: 'blue', state: (flowData?.endpointCount || 0) ? 'good' : 'neutral', stateLabel: `${flowData?.endpointCount || 0} endpoint${flowData?.endpointCount === 1 ? '' : 's'}`, metric: 'Signed HTTP POST' } },
    { id: 'delivered', type: 'flowNode', position: { x: 1530, y: 40 }, data: { title: 'Delivered', subtitle: '2xx response', icon: 'delivered', tone: 'green', state: 'good', stateLabel: 'Success', metric: `${metrics.status.success || 0} successful` } },
    { id: 'retry', type: 'flowNode', position: { x: 1530, y: 265 }, data: { title: 'Retry queue', subtitle: 'Exponential backoff', icon: 'retry', tone: 'amber', state: 'neutral', stateLabel: 'Up to 3 retries', metric: '~2s · ~4s · ~8s' } },
    { id: 'exhausted', type: 'flowNode', position: { x: 1275, y: 470 }, data: { title: 'Retries exhausted', subtitle: 'Four total attempts', icon: 'exhausted', tone: 'red', state: 'neutral', stateLabel: 'Terminal path', metric: `${metrics.status.failed_permanent || 0} permanent failures` } },
    { id: 'failed', type: 'flowNode', position: { x: 1530, y: 470 }, data: { title: 'Permanent failure', subtitle: 'Manual replay available', icon: 'failed', tone: 'red', state: 'neutral', stateLabel: 'Requires attention', metric: 'History preserved' } },
  ], [flowData, overview, metrics]);

  const edges = useMemo(() => {
    const main = ['producer-api', 'api-database', 'database-queue', 'queue-worker', 'worker-receiver'];
    const base = [
      ['producer', 'api', 'HTTPS'], ['api', 'database', 'persist'], ['database', 'queue', 'enqueue'], ['queue', 'worker', 'consume'], ['worker', 'receiver', 'signed webhook'],
    ];
    const blue = '#4F46E5';
    const marker = (color) => ({ type: MarkerType.ArrowClosed, width: 18, height: 18, color });
    const edgeStyle = (stroke, strokeWidth = 2.2) => ({ stroke, strokeWidth });
    return [
      ...base.map(([source, target, label], i) => ({ id: main[i], source, target, label, type: 'default', animated: true, markerEnd: marker(blue), style: edgeStyle(blue), labelStyle: { fill: '#3730A3', fontSize: 12, fontWeight: 600 }, labelBgStyle: { fill: '#FFFFFF', fillOpacity: 0.98 }, labelBgPadding: [7, 5], labelBgBorderRadius: 5 })),
      { id: 'receiver-delivered', source: 'receiver', target: 'delivered', label: '2xx accepted', markerEnd: marker('#16A34A'), type: 'default', style: edgeStyle('#16A34A', 2), labelStyle: { fill: '#15803D', fontSize: 12, fontWeight: 600 }, labelBgStyle: { fill: '#FFFFFF', fillOpacity: 0.98 }, labelBgPadding: [7, 5], labelBgBorderRadius: 5 },
      { id: 'receiver-retry', source: 'receiver', target: 'retry', label: 'non-2xx / error', markerEnd: marker('#D97706'), type: 'default', style: edgeStyle('#D97706', 2), labelStyle: { fill: '#B45309', fontSize: 12, fontWeight: 600 }, labelBgStyle: { fill: '#FFFFFF', fillOpacity: 0.98 }, labelBgPadding: [7, 5], labelBgBorderRadius: 5 },
      { id: 'retry-worker', source: 'retry', target: 'worker', label: 'scheduled retry', markerEnd: marker('#D97706'), type: 'default', animated: true, style: edgeStyle('#D97706', 2), labelStyle: { fill: '#B45309', fontSize: 12, fontWeight: 600 }, labelBgStyle: { fill: '#FFFFFF', fillOpacity: 0.98 }, labelBgPadding: [7, 5], labelBgBorderRadius: 5 },
      { id: 'retry-exhausted', source: 'retry', target: 'exhausted', label: 'attempt limit reached', markerEnd: marker('#B65D68'), type: 'default', style: edgeStyle('#B65D68', 2), labelStyle: { fill: '#954F59', fontSize: 10, fontWeight: 600 }, labelBgStyle: { fill: '#F5F7FC', fillOpacity: 0.96 }, labelBgPadding: [6, 4], labelBgBorderRadius: 4 },
      { id: 'exhausted-failed', source: 'exhausted', target: 'failed', markerEnd: marker('#B65D68'), type: 'default', style: edgeStyle('#B65D68', 2) },
    ];
  }, []);

  const onNodeClick = useCallback((_event, node) => onSelect(node), [onSelect]);
  return <div className="flow-canvas-wrap">
    <div className="flow-canvas-legend"><span><i className="legend-dot legend-blue" />Core path</span><span><i className="legend-dot legend-green" />Success</span><span><i className="legend-dot legend-amber" />Retry</span><span><i className="legend-dot legend-red" />Failure</span><span className="flow-canvas-hint">Select a node for details</span></div>
    <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} onNodeClick={onNodeClick} fitView fitViewOptions={{ padding: 0.16 }} minZoom={0.25} maxZoom={1.35} nodesDraggable={false} nodesConnectable={false} elementsSelectable proOptions={{ hideAttribution: true }}>
      <Background variant={BackgroundVariant.Dots} color="#A9BCD5" gap={20} size={2} />
      <CanvasControls />
    </ReactFlow>
  </div>;
}

export default function EventFlowCanvas({ flowData, overview, onSelect }) {
  return <ReactFlowProvider><Canvas flowData={flowData} overview={overview} onSelect={onSelect} /></ReactFlowProvider>;
}
