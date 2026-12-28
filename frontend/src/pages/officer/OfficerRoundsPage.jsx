import { AlertCircle, CheckCircle2, Upload } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import AppShell from '../../components/AppShell';
import StatusBadge from '../../components/StatusBadge';

export default function OfficerRoundsPage() {
  const { user } = useAuth();
  const [drives, setDrives] = useState([]);
  const [selectedDriveId, setSelectedDriveId] = useState('');
  const [applications, setApplications] = useState([]);
  const [csvContent, setCsvContent] = useState('');
  const [csvReport, setCsvReport] = useState(null);
  const [loadingDrives, setLoadingDrives] = useState(true);
  const [loadingApps, setLoadingApps] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  const loadDrives = useCallback(async () => {
    setLoadingDrives(true);
    setError('');
    try {
      const res = await apiRequest('/officer/drives', { token: user.idToken });
      const activeOrClosed = (res.drives || []).filter((d) => d.status !== 'DRAFT');
      setDrives(activeOrClosed);
      if (activeOrClosed.length > 0 && !selectedDriveId) {
        setSelectedDriveId(activeOrClosed[0].drive_id);
      }
    } catch (err) {
      setError(err?.message || 'Unable to load drives.');
    } finally {
      setLoadingDrives(false);
    }
  }, [selectedDriveId, user.idToken]);

  const loadApplications = useCallback(
    async (driveId) => {
      if (!driveId) {
        setApplications([]);
        return;
      }
      setLoadingApps(true);
      setError('');
      try {
        const res = await apiRequest(`/officer/drives/${driveId}/applications`, {
          token: user.idToken,
        });
        setApplications(res.applications || []);
      } catch (err) {
        setError(err?.message || 'Unable to load applicants.');
      } finally {
        setLoadingApps(false);
      }
    },
    [user.idToken]
  );

  useEffect(() => {
    loadDrives();
  }, [loadDrives]);

  useEffect(() => {
    if (selectedDriveId) {
      loadApplications(selectedDriveId);
    }
  }, [selectedDriveId, loadApplications]);

  const handleCsvFileSelect = async (file) => {
    if (!file) return;
    const text = await file.text();
    setCsvContent(text);
  };

  const handleCsvSubmit = async (e) => {
    e.preventDefault();
    if (!selectedDriveId || !csvContent.trim()) return;
    setError('');
    setCsvReport(null);
    setUploading(true);
    try {
      const report = await apiRequest(`/officer/drives/${selectedDriveId}/rounds/bulk-csv`, {
        method: 'POST',
        token: user.idToken,
        body: { csv_content: csvContent },
      });
      setCsvReport(report);
      await loadApplications(selectedDriveId);
    } catch (err) {
      setError(err?.message || 'Unable to process CSV.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Manage Rounds &amp; Bulk CSV Upload
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Upload round results matched by student roll number for published or closed drives.
          </p>
        </div>

        <select
          aria-label="Select Drive"
          disabled={loadingDrives || drives.length === 0}
          value={selectedDriveId}
          onChange={(e) => {
            setSelectedDriveId(e.target.value);
            setCsvReport(null);
          }}
          className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-600 focus:outline-none"
        >
          {drives.length === 0 ? (
            <option value="">No published or closed drives</option>
          ) : (
            drives.map((d) => (
              <option key={d.drive_id} value={d.drive_id}>
                {d.company_name} — {d.role} ({d.status})
              </option>
            ))
          )}
        </select>
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {!selectedDriveId ? (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center text-sm text-slate-600">
          Publish a drive first to view applicants and upload round results.
        </div>
      ) : (
        <div className="space-y-6">
          <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">Bulk CSV Round Import</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Required header: <code className="text-slate-800">roll_no,round,result,remarks</code>{' '}
                  (result: <code>PASSED</code>, <code>REJECTED</code>, or <code>SELECTED</code>)
                </p>
              </div>
              <label className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                <Upload className="h-3.5 w-3.5" />
                Load CSV File
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={(e) => handleCsvFileSelect(e.target.files?.[0])}
                  className="sr-only"
                />
              </label>
            </div>

            <form onSubmit={handleCsvSubmit} className="mt-4 space-y-3">
              <textarea
                rows={4}
                required
                placeholder="roll_no,round,result,remarks"
                value={csvContent}
                onChange={(e) => setCsvContent(e.target.value)}
                className="block w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-indigo-600 focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={uploading || !csvContent.trim()}
                  className="rounded-lg bg-indigo-700 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-800 disabled:opacity-60"
                >
                  {uploading ? 'Processing CSV...' : 'Upload & Process CSV'}
                </button>
              </div>
            </form>

            {csvReport && (
              <div className="mt-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
                <div className="flex items-center gap-2 font-semibold text-slate-900">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                  <span>
                    Processed {csvReport.total_rows} rows: {csvReport.updated_count} updated,{' '}
                    {csvReport.skipped_count} skipped
                  </span>
                </div>
                {csvReport.unknown_roll_numbers?.length > 0 && (
                  <p className="mt-2 text-rose-700">
                    Unknown roll numbers: <strong className="font-mono">{csvReport.unknown_roll_numbers.join(', ')}</strong>
                  </p>
                )}
                {csvReport.not_applied_roll_numbers?.length > 0 && (
                  <p className="mt-1 text-amber-800">
                    Did not apply to this drive:{' '}
                    <strong className="font-mono">{csvReport.not_applied_roll_numbers.join(', ')}</strong>
                  </p>
                )}
                {csvReport.invalid_rows?.length > 0 && (
                  <p className="mt-1 text-rose-700">
                    Invalid rows: {csvReport.invalid_rows.map((r) => `Row ${r.row}`).join(', ')}
                  </p>
                )}
              </div>
            )}
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
            <div className="border-b border-slate-200 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-slate-900">
                Applicants ({applications.length})
              </h2>
            </div>

            {loadingApps ? (
              <div className="space-y-3 p-5">
                <div className="h-8 animate-pulse rounded bg-slate-100" />
                <div className="h-8 animate-pulse rounded bg-slate-100" />
              </div>
            ) : applications.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-slate-500">
                No students have applied to this drive yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
                  <thead className="bg-slate-50 font-medium uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-2.5">Roll No</th>
                      <th className="px-4 py-2.5">Name</th>
                      <th className="px-4 py-2.5">Branch</th>
                      <th className="px-4 py-2.5">CGPA</th>
                      <th className="px-4 py-2.5">Current Round</th>
                      <th className="px-4 py-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {applications.map((app) => {
                      const stu = app.snapshot?.student || {};
                      return (
                        <tr key={app.student_id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-2.5 font-mono text-slate-800">
                            {stu.roll_no || '—'}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-slate-900">
                            {stu.name || app.student_id}
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">{stu.branch || '—'}</td>
                          <td className="px-4 py-2.5 tabular-nums text-slate-700">
                            {stu.cgpa ?? '—'}
                          </td>
                          <td className="px-4 py-2.5 text-slate-700">{app.current_round}</td>
                          <td className="px-4 py-2.5">
                            <StatusBadge status={app.status} />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}
