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
      <div className="flex flex-1 flex-col gap-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
              Placement Analytics Dashboard
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Live metrics computed directly from registered students, drives, and applications.
            </p>
          </div>

          <button
            type="button"
            onClick={loadDashboard}
            disabled={loading}
            className="inline-flex w-fit items-center gap-2 rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-700 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors hover:bg-zinc-50 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {error && (
          <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-5 py-3.5 text-sm text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={loadDashboard}
              className="rounded-md border border-rose-300 bg-white px-3 py-1 text-xs font-medium text-rose-800 hover:bg-rose-50 dark:border-rose-800 dark:bg-zinc-900 dark:text-rose-200"
            >
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="grid flex-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <div
                key={i}
                className="h-32 animate-pulse rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900"
              />
            ))}
          </div>
        ) : (
          data && (
            <div className="flex flex-1 flex-col gap-6">
              {/* Top KPI Row */}
              <section className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
                <div className="flex flex-col justify-between rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
                      Total Students
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      <Users className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-4 text-3xl font-bold tabular-nums tracking-tight text-zinc-900 dark:text-white">
                    {summary.total_students ?? 0}
                  </p>
                  <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
                    Verified:{' '}
                    <span className="font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">
                      {summary.verified_students ?? 0}
                    </span>
                  </p>
                </div>

                <Link
                  to="/officer/students"
                  className="group flex flex-col justify-between rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-colors hover:border-zinc-300 sm:p-6 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-600"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
                      Verification Queue
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/50 dark:text-amber-400">
                      <ShieldAlert className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-4 flex items-baseline justify-between">
                    <p className="text-3xl font-bold tabular-nums tracking-tight text-zinc-900 dark:text-white">
                      {summary.verification_queue_count ?? 0}
                    </p>
                    <span className="inline-flex items-center gap-1 text-sm font-medium text-zinc-700 group-hover:underline dark:text-zinc-300">
                      Review <ArrowUpRight className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
                    Profiles awaiting review
                  </p>
                </Link>

                <div className="flex flex-col justify-between rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
                      Published Drives
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      <Briefcase className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-4 text-3xl font-bold tabular-nums tracking-tight text-zinc-900 dark:text-white">
                    {summary.active_drives ?? 0}
                  </p>
                  <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
                    Closed drives:{' '}
                    <span className="font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">
                      {summary.closed_drives ?? 0}
                    </span>
                  </p>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
                      Placed Students
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                      <Award className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-4 text-3xl font-bold tabular-nums tracking-tight text-zinc-900 dark:text-white">
                    {summary.placed_students ?? 0}
                  </p>
                  <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
                    Active accepted offers only
                  </p>
                </div>
              </section>

              {/* Middle Funnel Summary + Conversion Rates Row */}
              <section className="grid gap-5 lg:grid-cols-12">
                <div className="flex flex-col justify-between rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:p-6 lg:col-span-4 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
                      Total Applications
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      <ClipboardList className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-4 text-3xl font-bold tabular-nums tracking-tight text-zinc-900 dark:text-white">
                    {summary.total_applications ?? 0}
                  </p>
                  <p className="mt-1.5 text-sm text-zinc-500 dark:text-zinc-400">
                    Across published and closed placement drives
                  </p>
                </div>

                <div className="flex flex-col justify-between rounded-xl border border-zinc-200/90 bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:p-6 lg:col-span-8 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium text-zinc-600 dark:text-zinc-400">
                      Conversion Rates
                    </span>
                    <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      <CheckCircle2 className="h-4 w-4" />
                    </span>
                  </div>
                  <div className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2">
                    <div>
                      <div className="flex items-baseline justify-between">
                        <p className="text-2xl font-bold tabular-nums text-zinc-900 dark:text-white">
                          {appliedToSelectedPct.toFixed(1)}%
                        </p>
                        <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                          Applied to Selected
                        </span>
                      </div>
                      <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-zinc-900 transition-all duration-300 dark:bg-zinc-200"
                          style={{ width: `${Math.min(100, appliedToSelectedPct)}%` }}
                        />
                      </div>
                    </div>

                    <div>
                      <div className="flex items-baseline justify-between">
                        <p className="text-2xl font-bold tabular-nums text-zinc-900 dark:text-white">
                          {selectedToAcceptedPct.toFixed(1)}%
                        </p>
                        <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                          Selected to Accepted
                        </span>
                      </div>
                      <div className="mt-2.5 h-2.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                        <div
                          className="h-full rounded-full bg-emerald-600 transition-all duration-300 dark:bg-emerald-400"
                          style={{ width: `${Math.min(100, selectedToAcceptedPct)}%` }}
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {/* Bottom Analytics Row (expands to fill remaining screen height) */}
              <section className="grid flex-1 gap-6 lg:grid-cols-12">
                <div className="flex flex-col rounded-xl border border-zinc-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] lg:col-span-4 dark:border-zinc-800 dark:bg-zinc-900">
                  <div>
                    <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                      Round-Wise Rejections
                    </h2>
                    <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                      Breakdown of rejected applications by round.
                    </p>
                  </div>
                  {rejections.length === 0 ? (
                    <div className="mt-5 flex flex-1 items-center justify-center rounded-xl border border-dashed border-zinc-200 py-10 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                      No rejection data recorded yet.
                    </div>
                  ) : (
                    <div className="mt-6 space-y-4">
                      {rejections.map((item) => (
                        <div key={item.round}>
                          <div className="flex justify-between text-sm">
                            <span className="font-medium text-zinc-800 dark:text-zinc-200">
                              {item.round}
                            </span>
                            <span className="font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                              {item.rejected_count}
                            </span>
                          </div>
                          <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                            <div
                              className="h-full rounded-full bg-rose-500 transition-all duration-300"
                              style={{
                                width: `${Math.round((item.rejected_count / maxRej) * 100)}%`,
                              }}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-col overflow-hidden rounded-xl border border-zinc-200/90 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04)] lg:col-span-8 dark:border-zinc-800 dark:bg-zinc-900">
                  <div className="border-b border-zinc-200 px-6 py-5 dark:border-zinc-800">
                    <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                      Company-Wise Trend
                    </h2>
                    <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
                      Funnel progression per placement drive.
                    </p>
                  </div>

                  {trends.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center px-6 py-14 text-center text-sm text-zinc-500 dark:text-zinc-400">
                      No drive application data yet.
                    </div>
                  ) : (
                    <div className="flex-1 overflow-x-auto">
                      <table className="min-w-full divide-y divide-zinc-200 text-left text-sm dark:divide-zinc-800">
                        <thead className="bg-zinc-50 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:bg-zinc-950/50 dark:text-zinc-400">
                          <tr>
                            <th className="px-6 py-3.5">Company</th>
                            <th className="px-6 py-3.5 text-right">Applied</th>
                            <th className="px-6 py-3.5 text-right">Shortlisted</th>
                            <th className="px-6 py-3.5 text-right">Selected</th>
                            <th className="px-6 py-3.5 text-right">Accepted</th>
                            <th className="px-6 py-3.5 text-right">Conversion</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                          {trends.map((row) => (
                            <tr
                              key={row.drive_id}
                              className="transition-colors hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40"
                            >
                              <td className="px-6 py-4 font-medium text-zinc-900 dark:text-white">
                                {row.company_name}
                              </td>
                              <td className="px-6 py-4 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                                {row.applied}
                              </td>
                              <td className="px-6 py-4 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                                {row.shortlisted}
                              </td>
                              <td className="px-6 py-4 text-right tabular-nums text-zinc-700 dark:text-zinc-300">
                                {row.selected}
                              </td>
                              <td className="px-6 py-4 text-right tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                                {row.offer_accepted}
                              </td>
                              <td className="px-6 py-4 text-right tabular-nums font-medium text-zinc-700 dark:text-zinc-300">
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
      </div>
    </AppShell>
  );
}
