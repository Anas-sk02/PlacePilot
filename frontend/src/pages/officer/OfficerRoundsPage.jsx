import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Search,
  Upload,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import AppShell from '../../components/AppShell';
import SelectMenu from '../../components/SelectMenu';
import StatusBadge from '../../components/StatusBadge';

const APPLICANT_TABS = [
  { id: 'ACTIVE', label: 'Active Candidates' },
  { id: 'SHORTLISTED', label: 'SHORTLISTED' },
  { id: 'SELECTED', label: 'SELECTED' },
  { id: 'REJECTED', label: 'REJECTED' },
  { id: 'ALL', label: 'ALL' },
];
const INACTIVE_ROUND_STATUSES = new Set(['REJECTED', 'DECLINED', 'SUPERSEDED']);

function escapeCsvCell(value) {
  let str = value === null || value === undefined ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str) && !/^-\d+(\.\d+)?$/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildApplicantsCsv(apps) {
  const customKeysSet = new Set();
  for (const app of apps) {
    const attrs = app.snapshot?.student?.custom_attributes || {};
    for (const key of Object.keys(attrs)) {
      customKeysSet.add(key);
    }
  }
  const customKeys = Array.from(customKeysSet).sort();

  const headers = [
    'roll_no',
    'name',
    'branch',
    'passing_year',
    'cgpa',
    'tenth_pct',
    'twelfth_pct',
    'active_backlogs',
    'status',
    'current_round',
    'applied_at',
    ...customKeys,
  ];

  const rows = apps.map((app) => {
    const stu = app.snapshot?.student || {};
    const attrs = stu.custom_attributes || {};
    return [
      stu.roll_no ?? '',
      stu.name ?? '',
      stu.branch ?? '',
      stu.passing_year ?? '',
      stu.cgpa ?? '',
      stu.tenth_pct ?? '',
      stu.twelfth_pct ?? '',
      stu.active_backlogs ?? '',
      app.status ?? '',
      app.current_round ?? '',
      app.applied_at ?? '',
      ...customKeys.map((k) => attrs[k] ?? ''),
    ]
      .map(escapeCsvCell)
      .join(',');
  });

  return [headers.join(','), ...rows].join('\n');
}

export default function OfficerRoundsPage() {
  const { user } = useAuth();
  const [drives, setDrives] = useState([]);
  const [selectedDriveId, setSelectedDriveId] = useState('');
  const [applications, setApplications] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ACTIVE');
  const [search, setSearch] = useState('');
  const [csvContent, setCsvContent] = useState('');
  const [csvReport, setCsvReport] = useState(null);
  const [loadingDrives, setLoadingDrives] = useState(true);
  const [loadingApps, setLoadingApps] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [selectedApp, setSelectedApp] = useState(null);
  const [modalError, setModalError] = useState('');
  const [openingFile, setOpeningFile] = useState('');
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

  const selectedDrive = useMemo(
    () => drives.find((d) => d.drive_id === selectedDriveId) || null,
    [drives, selectedDriveId]
  );

  const driveOptions = useMemo(
    () =>
      drives.map((d) => ({
        value: d.drive_id,
        label: `${d.company_name} — ${d.role} (${d.status})`,
      })),
    [drives]
  );

  const activeApplications = useMemo(
    () => applications.filter((a) => !INACTIVE_ROUND_STATUSES.has(a.status)),
    [applications]
  );

  const filteredApplications = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applications.filter((app) => {
      if (statusFilter === 'ACTIVE' && INACTIVE_ROUND_STATUSES.has(app.status)) {
        return false;
      }
      if (statusFilter !== 'ALL' && statusFilter !== 'ACTIVE' && app.status !== statusFilter) {
        return false;
      }
      if (q) {
        const stu = app.snapshot?.student || {};
        const hay = `${stu.roll_no || ''} ${stu.name || ''} ${stu.branch || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [applications, statusFilter, search]);

  const handleCsvFileSelect = async (file) => {
    if (!file) return;
    const text = await file.text();
    setCsvContent(text);
  };

  const handlePrefillActiveCsv = () => {
    const rows = activeApplications
      .map((a) => (a.snapshot?.student?.roll_no || '').trim())
      .filter(Boolean)
      .map((roll) => `${roll},,,`);
    setCsvContent(['roll_no,round,result,remarks', ...rows].join('\n'));
  };

  const handleExportCsv = () => {
    if (filteredApplications.length === 0) return;
    const csv = buildApplicantsCsv(filteredApplications);
    const slug = [
      selectedDrive?.company_name || 'drive',
      selectedDrive?.role || '',
      statusFilter.toLowerCase(),
    ]
      .join('-')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const filename = `${slug || 'applicants'}-applicants.csv`;

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleOpenApplicantFile = async (studentId, fileType, fromModal = false) => {
    if (fromModal) {
      setModalError('');
    } else {
      setError('');
    }
    setOpeningFile(`${studentId}:${fileType}`);
    try {
      const { download_url } = await apiRequest(
        `/officer/students/${studentId}/file-url?type=${fileType}`,
        { token: user.idToken }
      );
      window.open(download_url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      const msg = err?.message || `Unable to open ${fileType}.`;
      if (fromModal) {
        setModalError(msg);
      } else {
        setError(msg);
      }
    } finally {
      setOpeningFile('');
    }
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
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Manage Rounds &amp; Bulk CSV Upload
          </h1>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            Review applicant resumes &amp; snapshots, then upload round results by student roll
            number.
          </p>
        </div>

        <SelectMenu
          ariaLabel="Select Drive"
          disabled={loadingDrives || drives.length === 0}
          value={selectedDriveId}
          placeholder="No published or closed drives"
          options={driveOptions}
          onChange={(val) => {
            setSelectedDriveId(val);
            setCsvReport(null);
            setSelectedApp(null);
          }}
          className="w-full sm:w-80"
        />
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {!selectedDriveId ? (
        <div className="rounded-xl border border-dashed border-zinc-300 bg-white px-6 py-14 text-center text-xs text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
          Publish a drive first to view applicants and upload round results.
        </div>
      ) : (
        <div className="space-y-6">
          <section className="rounded-xl border border-zinc-200 bg-white p-5 sm:p-6 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                  <FileSpreadsheet className="h-4 w-4" />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                    Bulk CSV Round Import
                  </h2>
                  <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                    Required header:{' '}
                    <code className="text-zinc-800 dark:text-zinc-200">
                      roll_no,round,result,remarks
                    </code>{' '}
                    (result: <code>PASSED</code>, <code>REJECTED</code>, or <code>SELECTED</code>)
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeApplications.length > 0 && (
                  <button
                    type="button"
                    onClick={handlePrefillActiveCsv}
                    className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                  >
                    Pre-fill Active Roll Nos ({activeApplications.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setCsvContent('roll_no,round,result,remarks\n')}
                  className="rounded-lg border border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                >
                  Insert Header Row
                </button>
                <label className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800">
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
            </div>

            <form onSubmit={handleCsvSubmit} className="mt-4 space-y-3">
              <textarea
                rows={4}
                required
                placeholder="roll_no,round,result,remarks"
                value={csvContent}
                onChange={(e) => setCsvContent(e.target.value)}
                className="block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-400"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={uploading || !csvContent.trim()}
                  className="rounded-lg bg-zinc-900 px-4 py-1.5 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
                >
                  {uploading ? 'Processing CSV...' : 'Upload & Process CSV'}
                </button>
              </div>
            </form>

            {csvReport && (
              <div className="mt-4 rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs dark:border-zinc-800 dark:bg-zinc-950/60">
                <div className="flex items-center gap-2 font-semibold text-zinc-900 dark:text-white">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  <span>
                    Processed {csvReport.total_rows} rows: {csvReport.updated_count} updated,{' '}
                    {csvReport.skipped_count} skipped
                  </span>
                </div>
                {csvReport.unknown_roll_numbers?.length > 0 && (
                  <p className="mt-2 text-rose-700 dark:text-rose-400">
                    Unknown roll numbers:{' '}
                    <strong className="font-mono">
                      {csvReport.unknown_roll_numbers.join(', ')}
                    </strong>
                  </p>
                )}
                {csvReport.not_applied_roll_numbers?.length > 0 && (
                  <p className="mt-1 text-amber-800 dark:text-amber-300">
                    Did not apply to this drive:{' '}
                    <strong className="font-mono">
                      {csvReport.not_applied_roll_numbers.join(', ')}
                    </strong>
                  </p>
                )}
                {csvReport.already_rejected_roll_numbers?.length > 0 && (
                  <p className="mt-1 text-zinc-700 dark:text-zinc-300">
                    Already rejected in earlier round (skipped):{' '}
                    <strong className="font-mono">
                      {csvReport.already_rejected_roll_numbers.join(', ')}
                    </strong>
                  </p>
                )}
                {csvReport.invalid_rows?.length > 0 && (
                  <p className="mt-1 text-rose-700 dark:text-rose-400">
                    Invalid rows: {csvReport.invalid_rows.map((r) => `Row ${r.row}`).join(', ')}
                  </p>
                )}
              </div>
            )}
          </section>

          <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex flex-col gap-3 border-b border-zinc-200 px-5 py-3.5 lg:flex-row lg:items-center lg:justify-between dark:border-zinc-800">
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                Applicants ({filteredApplications.length}
                {statusFilter !== 'ALL' ? ` of ${applications.length}` : ''})
              </h2>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="search"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Filter by roll no or name..."
                    className="rounded-lg border border-zinc-200 bg-white py-1 pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-0.5 rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-800 dark:bg-zinc-950">
                  {APPLICANT_TABS.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setStatusFilter(tab.id)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        statusFilter === tab.id
                          ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                          : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  disabled={filteredApplications.length === 0}
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export CSV
                </button>
              </div>
            </div>

            {loadingApps ? (
              <div className="space-y-3 p-5">
                <div className="h-8 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />
                <div className="h-8 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />
              </div>
            ) : filteredApplications.length === 0 ? (
              <div className="px-6 py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                {applications.length === 0
                  ? 'No students have applied to this drive yet.'
                  : `No applicants in ${statusFilter} view.`}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-zinc-200 text-left text-xs dark:divide-zinc-800">
                  <thead className="bg-zinc-50 font-medium uppercase tracking-wider text-zinc-500 dark:bg-zinc-950/50 dark:text-zinc-400">
                    <tr>
                      <th className="px-4 py-2.5">Roll No</th>
                      <th className="px-4 py-2.5">Name</th>
                      <th className="px-4 py-2.5">Branch</th>
                      <th className="px-4 py-2.5">CGPA</th>
                      <th className="px-4 py-2.5">Current Round</th>
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5 text-right">Resume &amp; Info</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                    {filteredApplications.map((app) => {
                      const stu = app.snapshot?.student || {};
                      const isOpeningResume = openingFile === `${app.student_id}:resume`;
                      return (
                        <tr
                          key={app.student_id}
                          className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                        >
                          <td className="px-4 py-2.5 font-mono text-zinc-800 dark:text-zinc-200">
                            {stu.roll_no || '—'}
                          </td>
                          <td className="px-4 py-2.5 font-medium text-zinc-900 dark:text-white">
                            {stu.name || app.student_id}
                          </td>
                          <td className="px-4 py-2.5 text-zinc-700 dark:text-zinc-300">
                            {stu.branch || '—'}
                          </td>
                          <td className="px-4 py-2.5 tabular-nums text-zinc-700 dark:text-zinc-300">
                            {stu.cgpa ?? '—'}
                          </td>
                          <td className="px-4 py-2.5 text-zinc-700 dark:text-zinc-300">
                            {app.current_round}
                          </td>
                          <td className="px-4 py-2.5">
                            <StatusBadge status={app.status} />
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={isOpeningResume}
                                onClick={() =>
                                  handleOpenApplicantFile(app.student_id, 'resume', false)
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                              >
                                <FileText className="h-3 w-3" />
                                {isOpeningResume ? 'Opening...' : 'Resume'}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setModalError('');
                                  setSelectedApp(app);
                                }}
                                className="rounded-md border border-zinc-300 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                              >
                                Details
                              </button>
                            </div>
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

      {selectedApp && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-start justify-between border-b border-zinc-200 pb-4 dark:border-zinc-800">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                    {selectedApp.snapshot?.student?.name || selectedApp.student_id}
                  </h2>
                  <StatusBadge status={selectedApp.status} />
                </div>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Roll No:{' '}
                  <span className="font-mono">
                    {selectedApp.snapshot?.student?.roll_no || '—'}
                  </span>{' '}
                  · Stage: {selectedApp.current_round}
                </p>
              </div>
              <button
                type="button"
                aria-label="Close applicant details"
                onClick={() => setSelectedApp(null)}
                className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalError && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-zinc-200 bg-zinc-50 p-3.5 text-xs dark:border-zinc-800 dark:bg-zinc-950/60">
              <div>
                <span className="text-zinc-500 dark:text-zinc-400">Branch:</span>{' '}
                <strong className="text-zinc-900 dark:text-white">
                  {selectedApp.snapshot?.student?.branch || '—'}
                </strong>
              </div>
              <div>
                <span className="text-zinc-500 dark:text-zinc-400">Passing Year:</span>{' '}
                <strong className="tabular-nums text-zinc-900 dark:text-white">
                  {selectedApp.snapshot?.student?.passing_year ?? '—'}
                </strong>
              </div>
              <div>
                <span className="text-zinc-500 dark:text-zinc-400">CGPA (at apply):</span>{' '}
                <strong className="tabular-nums text-zinc-900 dark:text-white">
                  {selectedApp.snapshot?.student?.cgpa ?? '—'}
                </strong>
              </div>
              <div>
                <span className="text-zinc-500 dark:text-zinc-400">Active Backlogs:</span>{' '}
                <strong className="tabular-nums text-zinc-900 dark:text-white">
                  {selectedApp.snapshot?.student?.active_backlogs ?? '—'}
                </strong>
              </div>
              <div>
                <span className="text-zinc-500 dark:text-zinc-400">10th %:</span>{' '}
                <strong className="tabular-nums text-zinc-900 dark:text-white">
                  {selectedApp.snapshot?.student?.tenth_pct ?? '—'}
                </strong>
              </div>
              <div>
                <span className="text-zinc-500 dark:text-zinc-400">12th %:</span>{' '}
                <strong className="tabular-nums text-zinc-900 dark:text-white">
                  {selectedApp.snapshot?.student?.twelfth_pct ?? '—'}
                </strong>
              </div>
            </div>

            {Object.keys(selectedApp.snapshot?.student?.custom_attributes || {}).length > 0 && (
              <div className="mt-4 rounded-lg border border-zinc-200 p-3 text-xs dark:border-zinc-800">
                <p className="font-medium text-zinc-700 dark:text-zinc-200">Custom Attributes</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {Object.entries(selectedApp.snapshot.student.custom_attributes).map(([k, v]) => (
                    <div key={k}>
                      <span className="font-mono text-zinc-500 dark:text-zinc-400">{k}:</span>{' '}
                      <strong className="text-zinc-900 dark:text-white">{String(v)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4">
              <p className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                Student Documents (5-min S3 links)
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {[
                  { type: 'resume', label: 'Preview Resume' },
                  { type: 'marksheet', label: 'Preview Marksheet' },
                  { type: 'tenth_marksheet', label: 'Preview 10th Marksheet' },
                  { type: 'twelfth_marksheet', label: 'Preview 12th Marksheet' },
                ].map((doc) => (
                  <button
                    key={doc.type}
                    type="button"
                    disabled={openingFile === `${selectedApp.student_id}:${doc.type}`}
                    onClick={() =>
                      handleOpenApplicantFile(selectedApp.student_id, doc.type, true)
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    {doc.label} <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                ))}
              </div>
            </div>

            {selectedApp.round_history?.length > 0 && (
              <div className="mt-4 border-t border-zinc-200 pt-4 dark:border-zinc-800">
                <p className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                  Round History
                </p>
                <ol className="mt-2 space-y-1.5 border-l border-zinc-200 pl-3 text-xs dark:border-zinc-700">
                  {selectedApp.round_history.map((h, idx) => (
                    <li key={idx}>
                      <span className="font-medium text-zinc-900 dark:text-white">{h.round}</span>:{' '}
                      <span className="text-zinc-600 dark:text-zinc-300">{h.status_after}</span>
                      {h.remarks ? ` — ${h.remarks}` : ''}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </div>
        </div>
      )}
    </AppShell>
  );
}
