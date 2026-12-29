import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  MapPin,
  Search,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import AppShell from '../../components/AppShell';
import StatusBadge from '../../components/StatusBadge';

const FILTERS = [
  { id: 'ALL', label: 'All Drives' },
  { id: 'ELIGIBLE', label: 'Eligible Only' },
  { id: 'APPLIED', label: 'Applied' },
];

function formatDeadline(iso) {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export default function StudentDrivesPage() {
  const { user } = useAuth();
  const [drives, setDrives] = useState([]);
  const [filter, setFilter] = useState('ALL');
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [applyingId, setApplyingId] = useState(null);
  const [openingPdfId, setOpeningPdfId] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadDrives = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/student/drives', { token: user.idToken });
      setDrives(data.drives || []);
    } catch (err) {
      setError(err?.message || 'Unable to load placement drives.');
    } finally {
      setLoading(false);
    }
  }, [user.idToken]);

  useEffect(() => {
    loadDrives();
  }, [loadDrives]);

  const counts = useMemo(
    () => ({
      total: drives.length,
      eligible: drives.filter((d) => d.eligibility?.status === 'ELIGIBLE').length,
      applied: drives.filter((d) => d.already_applied).length,
    }),
    [drives]
  );

  const filteredDrives = useMemo(() => {
    const q = search.trim().toLowerCase();
    return drives.filter((d) => {
      if (filter === 'ELIGIBLE' && d.eligibility?.status !== 'ELIGIBLE') return false;
      if (filter === 'APPLIED' && !d.already_applied) return false;
      if (q) {
        const hay = `${d.company_name || ''} ${d.role || ''} ${d.location || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [drives, filter, search]);

  const handleApply = async (drive) => {
    setError('');
    setNotice('');
    setApplyingId(drive.drive_id);
    try {
      await apiRequest(`/student/drives/${drive.drive_id}/apply`, {
        method: 'POST',
        token: user.idToken,
        body: {},
      });
      setNotice(`Application submitted for ${drive.company_name} (${drive.role}).`);
      await loadDrives();
    } catch (err) {
      setError(err?.message || 'Unable to submit application.');
    } finally {
      setApplyingId(null);
    }
  };

  const handleViewJdPdf = async (drive) => {
    setError('');
    setOpeningPdfId(drive.drive_id);
    try {
      const { download_url } = await apiRequest(`/student/drives/${drive.drive_id}/pdf-url`, {
        token: user.idToken,
      });
      window.open(download_url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err?.message || 'Unable to open company JD PDF.');
    } finally {
      setOpeningPdfId(null);
    }
  };

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Published Placement Drives
          </h1>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            Your eligibility and exact qualifying reasons are evaluated against your verified profile.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search company or role..."
              className="rounded-lg border border-zinc-200 bg-white py-1.5 pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-400"
            />
          </div>

          <div className="flex w-fit items-center gap-0.5 rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                  filter === f.id
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!loading && (
        <div className="mb-5 grid grid-cols-3 gap-3">
          <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Published</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-zinc-900 dark:text-white">
              {counts.total}
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
              Eligible For You
            </p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
              {counts.eligible}
            </p>
          </div>
          <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Applied</p>
            <p className="mt-1 text-lg font-semibold tabular-nums text-zinc-900 dark:text-white">
              {counts.applied}
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadDrives}
            className="rounded-md border border-rose-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-rose-50 dark:border-rose-800 dark:bg-zinc-900"
          >
            Retry
          </button>
        </div>
      )}

      {notice && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="h-32 animate-pulse rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
          <div className="h-32 animate-pulse rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
        </div>
      ) : filteredDrives.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white px-6 py-14 text-center dark:border-zinc-700 dark:bg-zinc-900">
          <p className="text-sm font-medium text-zinc-800 dark:text-zinc-100">
            {drives.length === 0
              ? 'No placement drives are currently published.'
              : 'No drives match your selected filter.'}
          </p>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            {drives.length === 0
              ? 'Check back once your Placement Officer publishes upcoming campus drives.'
              : 'Switch back to All Drives or clear your search to see every published opportunity.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredDrives.map((drive) => {
            const eligStatus = drive.eligibility?.status || 'NOT_ELIGIBLE';
            const reasons = drive.eligibility?.reasons || [];
            const isExpanded = expandedId === drive.drive_id;
            const canApply =
              eligStatus === 'ELIGIBLE' && !drive.already_applied && !drive.is_deadline_passed;
            const rules = drive.rules || {};
            const initial = (drive.company_name || '?')[0].toUpperCase();

            return (
              <article
                key={drive.drive_id}
                className="rounded-xl border border-zinc-200 bg-white p-5 transition-colors hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-xs font-semibold text-zinc-800 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100">
                      {initial}
                    </span>
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                          {drive.company_name}
                        </h2>
                        <StatusBadge status={eligStatus} />
                        {drive.already_applied && (
                          <StatusBadge status={drive.application_status || 'APPLIED'} />
                        )}
                      </div>
                      <p className="mt-0.5 text-xs font-medium text-zinc-600 dark:text-zinc-300">
                        {drive.role}
                      </p>

                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                        <span className="font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">
                          {drive.ctc_lpa} LPA
                        </span>
                        {drive.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5" />
                            {drive.location}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <CalendarClock className="h-3.5 w-3.5" />
                          Deadline: {formatDeadline(drive.deadline)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    {drive.pdf_s3_key && (
                      <button
                        type="button"
                        disabled={openingPdfId === drive.drive_id}
                        onClick={() => handleViewJdPdf(drive)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                      >
                        <FileText className="h-3.5 w-3.5" />
                        {openingPdfId === drive.drive_id ? 'Opening...' : 'View JD PDF'}
                      </button>
                    )}
                    {drive.already_applied ? (
                      <span className="rounded-lg border border-zinc-200 bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                        Applied
                      </span>
                    ) : drive.is_deadline_passed ? (
                      <span className="rounded-lg border border-zinc-200 bg-zinc-100 px-3 py-1.5 text-xs font-medium text-zinc-500 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
                        Deadline Passed
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!canApply || applyingId === drive.drive_id}
                        onClick={() => handleApply(drive)}
                        className="rounded-lg bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:bg-zinc-200 disabled:text-zinc-500 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white dark:disabled:bg-zinc-800 dark:disabled:text-zinc-500"
                      >
                        {applyingId === drive.drive_id ? 'Applying...' : 'Apply Now'}
                      </button>
                    )}
                  </div>
                </div>

                {drive.description && (
                  <p className="mt-3 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                    {drive.description}
                  </p>
                )}

                <div className="mt-3.5 rounded-lg border border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs dark:border-zinc-800 dark:bg-zinc-950/60">
                  <p className="font-medium text-zinc-700 dark:text-zinc-200">
                    Eligibility Assessment
                  </p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-zinc-600 dark:text-zinc-400">
                    {reasons.map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                  {eligStatus === 'INFORMATION_REQUIRED' && (
                    <Link
                      to="/student/profile"
                      className="mt-2 inline-block font-medium text-zinc-900 underline dark:text-zinc-100"
                    >
                      Complete your profile
                    </Link>
                  )}
                </div>

                <div className="mt-3">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : drive.drive_id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-white"
                  >
                    {isExpanded ? (
                      <>
                        Hide eligibility criteria <ChevronUp className="h-3.5 w-3.5" />
                      </>
                    ) : (
                      <>
                        View eligibility criteria <ChevronDown className="h-3.5 w-3.5" />
                      </>
                    )}
                  </button>

                  {isExpanded && (
                    <div className="mt-2.5 grid gap-2 rounded-lg border border-zinc-200 bg-zinc-50/50 p-3 text-xs text-zinc-700 sm:grid-cols-3 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-300">
                      <div>
                        Min CGPA: <strong className="tabular-nums">{rules.min_cgpa ?? 'None'}</strong>
                      </div>
                      <div>
                        Min 10th %:{' '}
                        <strong className="tabular-nums">{rules.min_10th_pct ?? 'None'}</strong>
                      </div>
                      <div>
                        Min 12th %:{' '}
                        <strong className="tabular-nums">{rules.min_12th_pct ?? 'None'}</strong>
                      </div>
                      <div>
                        Max Backlogs:{' '}
                        <strong className="tabular-nums">{rules.max_active_backlogs ?? 'None'}</strong>
                      </div>
                      <div>
                        Branches:{' '}
                        <strong>
                          {!rules.allowed_branches?.length ||
                          rules.allowed_branches.some((b) =>
                            ['ALL', 'ALL BRANCHES', 'ANY', '*'].includes(String(b).trim().toUpperCase())
                          )
                            ? 'All'
                            : rules.allowed_branches.join(', ')}
                        </strong>
                      </div>
                      <div>
                        Passing Years:{' '}
                        <strong className="tabular-nums">
                          {rules.allowed_passing_years?.length
                            ? rules.allowed_passing_years.join(', ')
                            : 'All'}
                        </strong>
                      </div>
                      <div>
                        Placed Policy:{' '}
                        <strong>
                          {rules.allow_already_placed === false
                            ? 'Unplaced only'
                            : `Dream-Offer >= ${rules.dream_offer_multiplier ?? 1.5}x`}
                        </strong>
                      </div>
                      {rules.any_of?.length > 0 && (
                        <div className="sm:col-span-3">
                          Alternative Groups (any 1):{' '}
                          <span className="font-mono text-[11px] text-zinc-600 dark:text-zinc-400">
                            {JSON.stringify(rules.any_of)}
                          </span>
                        </div>
                      )}
                      {rules.custom_rules?.length > 0 && (
                        <div className="sm:col-span-3">
                          Custom Rules:{' '}
                          <strong>{rules.custom_rules.map((c) => c.label).join('; ')}</strong>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </AppShell>
  );
}
