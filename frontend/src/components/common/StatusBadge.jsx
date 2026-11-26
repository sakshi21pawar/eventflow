const labels = {
  success: 'Succeeded',
  pending: 'Pending',
  processing: 'Processing',
  failed: 'Failed',
  failed_permanent: 'Failed permanently',
  enabled: 'Enabled',
  disabled: 'Disabled',
  active: 'Active',
  revoked: 'Revoked',
  no_deliveries: 'No deliveries',
  unknown: 'Unknown',
};

export default function StatusBadge({ status }) {
  const value = status || 'unknown';
  return <span className={`status-badge status-${value}`}>{labels[value] || value}</span>;
}
