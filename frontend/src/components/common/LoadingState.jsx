import { LoaderCircle } from 'lucide-react';

export default function LoadingState({ label = 'Loading…', full = false }) {
  return (
    <div className={`loading-state ${full ? 'loading-state-full' : ''}`} role="status">
      <LoaderCircle size={18} className="spin" />
      <span>{label}</span>
    </div>
  );
}
