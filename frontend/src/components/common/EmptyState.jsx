import { Inbox } from 'lucide-react';

export default function EmptyState({ title = 'Nothing here yet', description = 'New activity will appear here when your workspace starts processing events.' }) {
  return (
    <div className="empty-state">
      <span className="empty-state-icon"><Inbox size={18} /></span>
      <strong>{title}</strong>
      <p>{description}</p>
    </div>
  );
}
