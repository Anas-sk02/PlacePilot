const BADGE_STYLES = {
  VERIFIED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  Student: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  Officer: 'bg-slate-900 text-white border-slate-900',
};

export default function StatusBadge({ status }) {
  const style = BADGE_STYLES[status] || 'bg-slate-100 text-slate-700 border-slate-200';
  return (
    <span
      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium tracking-tight ${style}`}
    >
      {status}
    </span>
  );
}
