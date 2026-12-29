import {
  AlertCircle,
  ArrowUpRight,
  Award,
  Briefcase,
  CheckCircle2,
  ClipboardList,
  RefreshCw,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import AppShell from '../../components/AppShell';

export default function OfficerDashboardPage() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/officer/dashboard', { token: user.idToken });
      setData(res);
    } catch (err) {
      setError(err?.message || 'Unable to load dashboard analytics.');
    } finally {
      setLoading(false);
    }
  }, [user.idToken]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const summary = data?.summary || {};
  const rates = data?.conversion_rates || {};
  const rejections = data?.round_wise_rejections || [];
  const trends = data?.company_wise_trend || [];
  const maxRej = rejections.reduce((m, r) => Math.max(m, r.rejected_count), 0) || 1;
  const appliedToSelectedPct = Number(rates.applied_to_selected_pct ?? 0);
  const selectedToAcceptedPct = Number(rates.selected_to_accepted_pct ?? 0);

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Placement Analytics Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Live metrics computed directly from registered students, drives, and applications.
          </p>
        </div>

        <button
          type="button"
          onClick={loadDashboard}
          disabled={loading}
          className="inline-flex w-fit items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 shadow-2xs transition-colors hover:bg-slate-50 disabled:opacity-60 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Analytics
        </button>
      </div>

      {error && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadDashboard}
            className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold text-rose-800 hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900 dark:text-rose-200"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
      ) : (
        data && (
          <div className="space-y-6">
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Total Students
                  </span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/80 dark:text-indigo-400">
                    <Users className="h-4 w-4" />
                  </span>
                </div>
                <p className="mt-3 text-3xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
                  {summary.total_students ?? 0}
                </p>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Verified:{' '}
                  <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                    {summary.verified_students ?? 0}
                  </span>
                </p>
              </div>

              <Link
                to="/officer/students"
                className={`group relative overflow-hidden rounded-2xl border bg-white p-5 shadow-2xs transition-all hover:-translate-y-0.5 dark:bg-slate-900 ${
                  (summary.verification_queue_count ?? 0) > 0
                    ? 'border-amber-300 hover:border-amber-400 dark:border-amber-800/80'
                    : 'border-slate-200/90 hover:border-indigo-300 dark:border-slate-800 dark:hover:border-indigo-700'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Verification Queue
                  </span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/80 dark:text-amber-400">
                    <ShieldAlert className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-3 flex items-baseline justify-between">
                  <p className="text-3xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
                    {summary.verification_queue_count ?? 0}
                  </p>
                  <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-indigo-600 group-hover:underline dark:text-indigo-400">
                    Review <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </div>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Profiles awaiting review
                </p>
              </Link>

              <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Published Drives
                  </span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-50 text-sky-600 dark:bg-sky-950/80 dark:text-sky-400">
                    <Briefcase className="h-4 w-4" />
                  </span>
                </div>
                <p className="mt-3 text-3xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
                  {summary.active_drives ?? 0}
                </p>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Closed drives:{' '}
                  <span className="font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                    {summary.closed_drives ?? 0}
                  </span>
                </p>
              </div>

              <div className="relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Placed Students
                  </span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/80 dark:text-emerald-400">
                    <Award className="h-4 w-4" />
                  </span>
                </div>
                <p className="mt-3 text-3xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
                  {summary.placed_students ?? 0}
                </p>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Active accepted offers only
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs sm:col-span-2 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Total Applications
                  </span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    <ClipboardList className="h-4 w-4" />
                  </span>
                </div>
                <p className="mt-3 text-3xl font-bold tabular-nums tracking-tight text-slate-900 dark:text-white">
                  {summary.total_applications ?? 0}
                </p>
                <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                  Across published and closed placement drives
                </p>
              </div>

              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs sm:col-span-2 dark:border-slate-800 dark:bg-slate-900">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                    Conversion Rates
                  </span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-950/80 dark:text-indigo-400">
                    <CheckCircle2 className="h-4 w-4" />
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-5">
                  <div>
                    <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {appliedToSelectedPct.toFixed(1)}%
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Applied to Selected
                    </p>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-indigo-600 dark:bg-indigo-400"
                        style={{ width: `${Math.min(100, appliedToSelectedPct)}%` }}
                      />
                    </div>
                  </div>
                  <div>
                    <p className="text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {selectedToAcceptedPct.toFixed(1)}%
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      Selected to Accepted
                    </p>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400"
                        style={{ width: `${Math.min(100, selectedToAcceptedPct)}%` }}
                      />
                    </div>
                  </div>
                </div>
              </div>
            </section>

            <section className="grid gap-6 lg:grid-cols-3">
              <div className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Round-Wise Rejections
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Breakdown of rejected applications by round.
                </p>
                {rejections.length === 0 ? (
                  <div className="mt-6 rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    No rejection data recorded yet.
                  </div>
                ) : (
                  <div className="mt-5 space-y-3.5">
                    {rejections.map((item) => (
                      <div key={item.round}>
                        <div className="flex justify-between text-xs">
                          <span className="font-semibold text-slate-700 dark:text-slate-200">
                            {item.round}
                          </span>
                          <span className="font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                            {item.rejected_count}
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                          <div
                            className="h-full rounded-full bg-rose-500"
                            style={{ width: `${Math.round((item.rejected_count / maxRej) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-2xs lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
                <div className="border-b border-slate-200 px-5 py-4 dark:border-slate-800">
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Company-Wise Trend
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    Funnel progression per placement drive.
                  </p>
                </div>

                {trends.length === 0 ? (
                  <div className="px-6 py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                    No drive application data yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-xs dark:divide-slate-800">
                      <thead className="bg-slate-50 font-semibold uppercase tracking-wider text-slate-500 dark:bg-slate-950/60 dark:text-slate-400">
                        <tr>
                          <th className="px-4 py-3">Company</th>
                          <th className="px-4 py-3 text-right">Applied</th>
                          <th className="px-4 py-3 text-right">Shortlisted</th>
                          <th className="px-4 py-3 text-right">Selected</th>
                          <th className="px-4 py-3 text-right">Accepted</th>
                          <th className="px-4 py-3 text-right">Conversion</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {trends.map((row) => (
                          <tr
                            key={row.drive_id}
                            className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                          >
                            <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white">
                              {row.company_name}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                              {row.applied}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                              {row.shortlisted}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-slate-700 dark:text-slate-300">
                              {row.selected}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                              {row.offer_accepted}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums font-medium text-slate-700 dark:text-slate-300">
                              {Number(row.conversion_pct ?? 0).toFixed(1)}%
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </section>
          </div>
        )
      )}
    </AppShell>
  );
}
