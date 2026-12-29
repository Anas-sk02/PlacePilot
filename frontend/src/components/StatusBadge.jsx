const BADGE_CONFIG = {
  // Verification statuses
  VERIFIED: {
    pill: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/80',
    dot: 'bg-emerald-500',
  },
  PENDING: {
    pill: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/80',
    dot: 'bg-amber-500',
  },
  REJECTED: {
    pill: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/80',
    dot: 'bg-rose-500',
  },
  // Eligibility statuses
  ELIGIBLE: {
    pill: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/80',
    dot: 'bg-emerald-500',
  },
  NOT_ELIGIBLE: {
    pill: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/80',
    dot: 'bg-rose-500',
  },
  INFORMATION_REQUIRED: {
    pill: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/80',
    dot: 'bg-sky-500',
  },
  VERIFICATION_PENDING: {
    pill: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800/80',
    dot: 'bg-amber-500',
  },
  // Drive statuses
  DRAFT: {
    pill: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    dot: 'bg-slate-400',
  },
  PUBLISHED: {
    pill: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/80',
    dot: 'bg-emerald-500',
  },
  CLOSED: {
    pill: 'bg-slate-100 text-slate-600 border-slate-300 dark:bg-slate-800/90 dark:text-slate-400 dark:border-slate-700',
    dot: 'bg-slate-500',
  },
  // Application statuses
  APPLIED: {
    pill: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/80',
    dot: 'bg-indigo-500',
  },
  SHORTLISTED: {
    pill: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800/80',
    dot: 'bg-sky-500',
  },
  SELECTED: {
    pill: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/80',
    dot: 'bg-emerald-500',
  },
  OFFER_ACCEPTED: {
    pill: 'bg-emerald-700 text-white border-emerald-700 dark:bg-emerald-600 dark:border-emerald-500',
    dot: 'bg-white',
  },
  SUPERSEDED: {
    pill: 'bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700',
    dot: 'bg-slate-400',
  },
  DECLINED: {
    pill: 'bg-rose-50 text-rose-600 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800/80',
    dot: 'bg-rose-500',
  },
  // Roles
  Student: {
    pill: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800/80',
    dot: 'bg-indigo-500',
  },
  Officer: {
    pill: 'bg-slate-900 text-white border-slate-900 dark:bg-indigo-600 dark:border-indigo-500',
    dot: 'bg-emerald-400',
  },
};

export default function StatusBadge({ status }) {
  const cfg = BADGE_CONFIG[status] || {
    pill: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    dot: 'bg-slate-400',
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-tight ${cfg.pill}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${cfg.dot}`} aria-hidden="true" />
      {status}
    </span>
  );
}
