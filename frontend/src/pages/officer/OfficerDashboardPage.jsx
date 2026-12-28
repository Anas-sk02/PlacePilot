import {
  AlertCircle,
  ArrowUpRight,
  Award,
  Briefcase,
  CheckCircle2,
  ClipboardList,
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

  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-xl font-semibold tracking-tight text-slate-900">
          Placement Analytics Dashboard
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Live metrics computed directly from registered students, drives, and applications.
        </p>
      </div>

      {error && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadDashboard}
            className="rounded-md border border-rose-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-rose-50"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : (
        data && (
          <div className="space-y-6">
            <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Total Students</span>
                  <Users className="h-4 w-4 text-slate-400" />
                </div>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
                  {summary.total_students ?? 0}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Verified: <span className="tabular-nums">{summary.verified_students ?? 0}</span>
                </p>
              </div>

              <Link
                to="/officer/students"
                className="group rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-colors hover:border-indigo-300"
              >
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Verification Queue</span>
                  <ShieldAlert className="h-4 w-4 text-amber-500" />
                </div>
                <div className="mt-2 flex items-baseline justify-between">
                  <p className="text-2xl font-semibold tabular-nums text-slate-900">
                    {summary.verification_queue_count ?? 0}
                  </p>
                  <span className="inline-flex items-center gap-0.5 text-xs font-medium text-indigo-700 group-hover:underline">
                    Review <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">Profiles awaiting review</p>
              </Link>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Published Drives</span>
                  <Briefcase className="h-4 w-4 text-slate-400" />
                </div>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
                  {summary.active_drives ?? 0}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Closed drives: <span className="tabular-nums">{summary.closed_drives ?? 0}</span>
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Placed Students</span>
                  <Award className="h-4 w-4 text-emerald-600" />
                </div>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
                  {summary.placed_students ?? 0}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Active accepted offers only
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:col-span-2">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Total Applications</span>
                  <ClipboardList className="h-4 w-4 text-slate-400" />
                </div>
                <p className="mt-2 text-2xl font-semibold tabular-nums text-slate-900">
                  {summary.total_applications ?? 0}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Across published and closed placement drives
                </p>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs sm:col-span-2">
                <div className="flex items-center justify-between text-xs font-medium text-slate-500">
                  <span>Conversion Rates</span>
                  <CheckCircle2 className="h-4 w-4 text-indigo-600" />
                </div>
                <div className="mt-2 grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xl font-semibold tabular-nums text-slate-900">
                      {Number(rates.applied_to_selected_pct ?? 0).toFixed(1)}%
                    </p>
                    <p className="text-xs text-slate-500">Applied to Selected</p>
                  </div>
                  <div>
                    <p className="text-xl font-semibold tabular-nums text-slate-900">
                      {Number(rates.selected_to_accepted_pct ?? 0).toFixed(1)}%
                    </p>
                    <p className="text-xs text-slate-500">Selected to Accepted</p>
                  </div>
                </div>
              </div>
            </section>

            <section className="grid gap-6 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                <h2 className="text-sm font-semibold text-slate-900">Round-Wise Rejections</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Breakdown of rejected applications by round.
                </p>
                {rejections.length === 0 ? (
                  <p className="mt-6 text-center text-xs text-slate-500">
                    No rejection data recorded yet.
                  </p>
                ) : (
                  <div className="mt-4 space-y-3">
                    {rejections.map((item) => (
                      <div key={item.round}>
                        <div className="flex justify-between text-xs">
                          <span className="font-medium text-slate-700">{item.round}</span>
                          <span className="tabular-nums text-slate-600">{item.rejected_count}</span>
                        </div>
                        <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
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

              <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs lg:col-span-2">
                <div className="border-b border-slate-200 px-5 py-4">
                  <h2 className="text-sm font-semibold text-slate-900">Company-Wise Trend</h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Funnel progression per placement drive.
                  </p>
                </div>

                {trends.length === 0 ? (
                  <div className="px-6 py-10 text-center text-xs text-slate-500">
                    No drive application data yet.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                      <thead className="bg-slate-50 font-medium uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="px-4 py-2.5">Company</th>
                          <th className="px-4 py-2.5 text-right">Applied</th>
                          <th className="px-4 py-2.5 text-right">Shortlisted</th>
                          <th className="px-4 py-2.5 text-right">Selected</th>
                          <th className="px-4 py-2.5 text-right">Accepted</th>
                          <th className="px-4 py-2.5 text-right">Conversion</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {trends.map((row) => (
                          <tr key={row.drive_id} className="hover:bg-slate-50/70">
                            <td className="px-4 py-2.5 font-medium text-slate-900">
                              {row.company_name}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">
                              {row.applied}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">
                              {row.shortlisted}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">
                              {row.selected}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums font-medium text-emerald-700">
                              {row.offer_accepted}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums text-slate-700">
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
