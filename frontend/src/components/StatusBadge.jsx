const BADGE_STYLES = {
  // Verification statuses
  VERIFIED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200',
  // Eligibility statuses
  ELIGIBLE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  NOT_ELIGIBLE: 'bg-rose-50 text-rose-700 border-rose-200',
  INFORMATION_REQUIRED: 'bg-sky-50 text-sky-800 border-sky-200',
  VERIFICATION_PENDING: 'bg-amber-50 text-amber-800 border-amber-200',
  // Drive statuses
  DRAFT: 'bg-slate-100 text-slate-700 border-slate-200',
  PUBLISHED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  CLOSED: 'bg-slate-100 text-slate-600 border-slate-300',
  // Application statuses
  APPLIED: 'bg-indigo-50 text-indigo-700 border-indigo-200',
  SHORTLISTED: 'bg-sky-50 text-sky-800 border-sky-200',
  SELECTED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  OFFER_ACCEPTED: 'bg-emerald-700 text-white border-emerald-700',
  SUPERSEDED: 'bg-slate-100 text-slate-500 border-slate-200',
  DECLINED: 'bg-rose-50 text-rose-600 border-rose-200',
  // Roles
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
