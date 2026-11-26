import { Handle, Position } from '@xyflow/react';
import { Activity, AppWindow, Boxes, CheckCircle2, CircleAlert, Database, GitBranch, LockKeyhole, Radio, RotateCcw, ServerCog, Webhook, XCircle } from 'lucide-react';

const icons = { producer: AppWindow, api: LockKeyhole, database: Database, queue: Boxes, worker: ServerCog, receiver: Webhook, delivered: CheckCircle2, retry: RotateCcw, exhausted: CircleAlert, failed: XCircle, activity: Activity, branch: GitBranch, radio: Radio };
const stages = { producer: 'PRODUCER', api: 'INGESTION', database: 'PERSISTENCE', queue: 'QUEUE', worker: 'DELIVERY', receiver: 'DESTINATION', delivered: 'SUCCESS', retry: 'RETRY PATH', exhausted: 'TERMINAL STATE', failed: 'ACTION REQUIRED' };

export default function FlowNode({ data, selected }) {
  const Icon = icons[data.icon] || Activity;
  return <div className={`flow-node flow-node-${data.tone || 'blue'} ${selected ? 'flow-node-selected' : ''}`}>
    <Handle type="target" position={Position.Left} className="flow-handle" />
    <div className="flow-node-top"><span className="flow-node-icon"><Icon size={17} /></span><span className="flow-node-stage">{stages[data.icon] || 'INFRASTRUCTURE'}</span><span className={`flow-node-status flow-status-${data.state || 'neutral'}`}><i />{data.stateLabel || 'Connected'}</span></div>
    <strong>{data.title}</strong>
    <p>{data.subtitle}</p>
    {data.metric && <span className="flow-node-metric">{data.metric}</span>}
    <Handle type="source" position={Position.Right} className="flow-handle" />
  </div>;
}
