import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  MapPin,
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
  const [expandedId, setExpandedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [applyingId, setApplyingId] = useState(null);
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

  const filteredDrives = useMemo(() => {
    if (filter === 'ELIGIBLE') {
      return drives.filter((d) => d.eligibility?.status === 'ELIGIBLE');
    }
    if (filter === 'APPLIED') {
      return drives.filter((d) => d.already_applied);
    }
    return drives;
  }, [drives, filter]);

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

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Published Placement Drives
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Your eligibility and exact qualifying reasons are evaluated against your verified profile.
          </p>
        </div>

        <div className="flex w-fit items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                filter === f.id
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadDrives}
            className="rounded-md border border-rose-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-rose-50"
          >
            Retry
          </button>
        </div>
      )}

      {notice && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white" />
          <div className="h-36 animate-pulse rounded-xl border border-slate-200 bg-white" />
        </div>
      ) : filteredDrives.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center">
          <p className="text-sm font-medium text-slate-800">
            {drives.length === 0
              ? 'No placement drives are currently published.'
              : 'No drives match your selected filter.'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {drives.length === 0
              ? 'Check back once your Placement Officer publishes upcoming campus drives.'
              : 'Switch back to All Drives to see every published opportunity.'}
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

            return (
              <article
                key={drive.drive_id}
                className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <h2 className="text-base font-semibold text-slate-900">
                        {drive.company_name}
                      </h2>
                      <StatusBadge status={eligStatus} />
                      {drive.already_applied && (
                        <StatusBadge status={drive.application_status || 'APPLIED'} />
                      )}
                    </div>
                    <p className="mt-0.5 text-sm font-medium text-slate-700">{drive.role}</p>

                    <div className="mt-2.5 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-600">
                      <span className="font-semibold tabular-nums text-slate-900">
                        {drive.ctc_lpa} LPA
                      </span>
                      {drive.location && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3.5 w-3.5 text-slate-400" />
                          {drive.location}
                        </span>
                      )}
                      <span className="inline-flex items-center gap-1">
                        <CalendarClock className="h-3.5 w-3.5 text-slate-400" />
                        Deadline: {formatDeadline(drive.deadline)}
                      </span>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {drive.already_applied ? (
                      <span className="rounded-lg border border-indigo-200 bg-indigo-50 px-3.5 py-2 text-xs font-medium text-indigo-700">
                        Applied
                      </span>
                    ) : drive.is_deadline_passed ? (
                      <span className="rounded-lg border border-slate-200 bg-slate-100 px-3.5 py-2 text-xs font-medium text-slate-500">
                        Deadline Passed
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={!canApply || applyingId === drive.drive_id}
                        onClick={() => handleApply(drive)}
                        className="rounded-lg bg-indigo-700 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-indigo-800 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500"
                      >
                        {applyingId === drive.drive_id ? 'Applying...' : 'Apply Now'}
                      </button>
                    )}
                  </div>
                </div>

                {drive.description && (
                  <p className="mt-3 text-xs leading-relaxed text-slate-600">{drive.description}</p>
                )}

                <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs">
                  <p className="font-medium text-slate-700">Eligibility Assessment</p>
                  <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-600">
                    {reasons.map((reason, idx) => (
                      <li key={idx}>{reason}</li>
                    ))}
                  </ul>
                  {eligStatus === 'INFORMATION_REQUIRED' && (
                    <Link
                      to="/student/profile"
                      className="mt-2 inline-block font-medium text-indigo-700 underline hover:text-indigo-800"
                    >
                      Complete your profile
                    </Link>
                  )}
                </div>

                <div className="mt-3">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : drive.drive_id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900"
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
                    <div className="mt-2.5 grid gap-2 rounded-lg border border-slate-200 p-3 text-xs text-slate-700 sm:grid-cols-3">
                      <div>
                        Min CGPA: <strong className="tabular-nums">{rules.min_cgpa ?? 'None'}</strong>
                      </div>
                      <div>
                        Min 10th %: <strong className="tabular-nums">{rules.min_10th_pct ?? 'None'}</strong>
                      </div>
                      <div>
                        Min 12th %: <strong className="tabular-nums">{rules.min_12th_pct ?? 'None'}</strong>
                      </div>
                      <div>
                        Max Backlogs:{' '}
                        <strong className="tabular-nums">{rules.max_active_backlogs ?? 'None'}</strong>
                      </div>
                      <div>
                        Branches:{' '}
                        <strong>
                          {rules.allowed_branches?.length ? rules.allowed_branches.join(', ') : 'All'}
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
                          <span className="font-mono text-[11px] text-slate-600">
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
