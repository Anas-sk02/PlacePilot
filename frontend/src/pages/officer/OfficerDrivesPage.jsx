import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  FileUp,
  Lock,
  Plus,
  Send,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest, uploadPdfToPresignedUrl } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import AppShell from '../../components/AppShell';
import SelectMenu from '../../components/SelectMenu';
import StatusBadge from '../../components/StatusBadge';

const EMPTY_FORM = {
  drive_id: null,
  company_name: '',
  role: '',
  ctc_lpa: '',
  location: '',
  deadline: '',
  description: '',
  pdf_s3_key: '',
  min_cgpa: '7.0',
  min_10th_pct: '60',
  min_12th_pct: '60',
  max_active_backlogs: '0',
  allowed_branches: '',
  allowed_passing_years: '',
  allow_already_placed: true,
  dream_offer_multiplier: '1.5',
  any_of: [],
  custom_rules: [],
};

const CUSTOM_OP_OPTIONS = [
  { value: '>=', label: '>=' },
  { value: '<=', label: '<=' },
  { value: '==', label: '==' },
  { value: '!=', label: '!=' },
  { value: 'in', label: 'in' },
];

function toDatetimeLocal(iso) {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function parseList(str) {
  return str
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const INPUT_CLASS =
  'mt-1 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-400';

export default function OfficerDrivesPage() {
  const { user } = useAuth();
  const [drives, setDrives] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [customFields, setCustomFields] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [baselineRules, setBaselineRules] = useState(null);
  const [extracting, setExtracting] = useState(false);
  const [openingPdfId, setOpeningPdfId] = useState(null);
  const [extractError, setExtractError] = useState('');
  const [extractWarnings, setExtractWarnings] = useState([]);
  const [extractNotice, setExtractNotice] = useState('');
  const [simulating, setSimulating] = useState(false);
  const [simResult, setSimResult] = useState(null);
  const [simError, setSimError] = useState('');
  const [closeModalDrive, setCloseModalDrive] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [drvRes, cfRes] = await Promise.all([
        apiRequest('/officer/drives', { token: user.idToken }),
        apiRequest('/officer/custom-fields', { token: user.idToken }),
      ]);
      setDrives(drvRes.drives || []);
      setCustomFields(cfRes.custom_fields || []);
    } catch (err) {
      setError(err?.message || 'Unable to load placement drives.');
    } finally {
      setLoading(false);
    }
  }, [user.idToken]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const loadDriveIntoForm = (drive) => {
    const r = drive.rules || {};
    setForm({
      drive_id: drive.drive_id,
      company_name: drive.company_name || '',
      role: drive.role || '',
      ctc_lpa: String(drive.ctc_lpa ?? ''),
      location: drive.location || '',
      deadline: toDatetimeLocal(drive.deadline),
      description: drive.description || '',
      pdf_s3_key: drive.pdf_s3_key || '',
      min_cgpa: r.min_cgpa !== null && r.min_cgpa !== undefined ? String(r.min_cgpa) : '',
      min_10th_pct: r.min_10th_pct !== null && r.min_10th_pct !== undefined ? String(r.min_10th_pct) : '',
      min_12th_pct: r.min_12th_pct !== null && r.min_12th_pct !== undefined ? String(r.min_12th_pct) : '',
      max_active_backlogs:
        r.max_active_backlogs !== null && r.max_active_backlogs !== undefined
          ? String(r.max_active_backlogs)
          : '',
      allowed_branches: (r.allowed_branches || []).join(', '),
      allowed_passing_years: (r.allowed_passing_years || []).join(', '),
      allow_already_placed: r.allow_already_placed !== false,
      dream_offer_multiplier: String(r.dream_offer_multiplier ?? 1.5),
      any_of: (r.any_of || []).map((g) => ({
        min_cgpa: g.min_cgpa ?? '',
        min_10th_pct: g.min_10th_pct ?? '',
        min_12th_pct: g.min_12th_pct ?? '',
      })),
      custom_rules: (r.custom_rules || []).map((c) => ({
        field: c.field || '',
        op: c.op || '>=',
        value: String(c.value ?? ''),
        label: c.label || '',
      })),
    });
    setBaselineRules(drive.rules || null);
    setExtractError('');
    setExtractWarnings([]);
    setExtractNotice('');
    setSimResult(null);
    setSimError('');
    setError('');
    setNotice('');
  };

  const resetFormState = () => {
    setForm(EMPTY_FORM);
    setBaselineRules(null);
    setExtractError('');
    setExtractWarnings([]);
    setExtractNotice('');
    setSimResult(null);
    setSimError('');
  };

  const handleViewJdPdf = async (driveId) => {
    if (!driveId) return;
    setError('');
    setOpeningPdfId(driveId);
    try {
      const { download_url } = await apiRequest(`/officer/drives/${driveId}/pdf-url`, {
        token: user.idToken,
      });
      window.open(download_url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err?.message || 'Unable to open company JD PDF.');
    } finally {
      setOpeningPdfId(null);
    }
  };

  const buildRulesPayload = () => {
    const customRulesPayload = form.custom_rules
      .filter((c) => c.field.trim() && c.value !== '')
      .map((c) => {
        const cfDef = customFields.find((f) => f.field_key === c.field.trim());
        let parsedVal = c.value;
        if (c.op === 'in') {
          parsedVal = parseList(c.value);
        } else if (cfDef?.field_type === 'boolean') {
          parsedVal = c.value === 'true' || c.value === true;
        } else if (cfDef?.field_type === 'number' || ['>=', '<=', '>', '<'].includes(c.op)) {
          parsedVal = Number(c.value);
        }
        return {
          field: c.field.trim(),
          op: c.op,
          value: parsedVal,
          label: c.label.trim() || `${c.field.trim()} ${c.op} ${c.value}`,
        };
      });

    const anyOfPayload = form.any_of
      .map((g) => {
        const grp = {};
        if (g.min_cgpa !== '') grp.min_cgpa = Number(g.min_cgpa);
        if (g.min_10th_pct !== '') grp.min_10th_pct = Number(g.min_10th_pct);
        if (g.min_12th_pct !== '') grp.min_12th_pct = Number(g.min_12th_pct);
        return grp;
      })
      .filter((g) => Object.keys(g).length > 0);

    const parsedYears = parseList(form.allowed_passing_years).map((y) => Number(y));
    if (parsedYears.some((y) => !Number.isInteger(y) || y < 2000 || y > 2100)) {
      throw new Error('Allowed passing years must be valid 4-digit integer years (e.g. 2026).');
    }

    return {
      min_cgpa: form.min_cgpa !== '' ? Number(form.min_cgpa) : null,
      min_10th_pct: form.min_10th_pct !== '' ? Number(form.min_10th_pct) : null,
      min_12th_pct: form.min_12th_pct !== '' ? Number(form.min_12th_pct) : null,
      max_active_backlogs:
        form.max_active_backlogs !== '' ? Number(form.max_active_backlogs) : null,
      allowed_branches: parseList(form.allowed_branches).map((b) => b.toUpperCase()),
      allowed_passing_years: parsedYears,
      allow_already_placed: form.allow_already_placed,
      dream_offer_multiplier: Number(form.dream_offer_multiplier || 1.5),
      any_of: anyOfPayload,
      custom_rules: customRulesPayload,
    };
  };

  const buildPayload = () => {
    const deadlineIso = form.deadline ? new Date(form.deadline).toISOString() : '';
    return {
      company_name: form.company_name.trim(),
      role: form.role.trim(),
      ctc_lpa: Number(form.ctc_lpa),
      location: form.location.trim(),
      description: form.description.trim(),
      deadline: deadlineIso,
      pdf_s3_key: form.pdf_s3_key || null,
      rules: buildRulesPayload(),
    };
  };

  const handlePdfUploadAndExtract = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setExtractError('');
    setExtractWarnings([]);
    setExtractNotice('');

    const isPdfMime = !file.type || file.type === 'application/pdf';
    const isPdfExt = file.name?.toLowerCase().endsWith('.pdf');
    if (!isPdfMime || (!isPdfExt && file.type !== 'application/pdf')) {
      setExtractError('Only PDF files (.pdf) are supported for JD rule extraction.');
      return;
    }
    if (file.size < 1) {
      setExtractError('Uploaded PDF file is empty.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setExtractError('PDF exceeds the 5 MB upload limit.');
      return;
    }

    setExtracting(true);
    try {
      const presign = await apiRequest('/officer/drives/upload-pdf-url', {
        method: 'POST',
        token: user.idToken,
        body: { content_type: 'application/pdf', file_size: file.size },
      });
      await uploadPdfToPresignedUrl(presign.upload_url, file);
      const res = await apiRequest('/officer/drives/extract-rules', {
        method: 'POST',
        token: user.idToken,
        body: { pdf_s3_key: presign.s3_key },
      });

      const ext = res.extracted || {};
      const r = ext.rules || {};
      setForm((prev) => ({
        ...prev,
        company_name: ext.company_name || prev.company_name,
        role: ext.role || prev.role,
        ctc_lpa:
          ext.ctc_lpa !== null && ext.ctc_lpa !== undefined ? String(ext.ctc_lpa) : prev.ctc_lpa,
        location: ext.location || prev.location,
        description: ext.description || prev.description,
        pdf_s3_key: presign.s3_key,
        min_cgpa: r.min_cgpa !== null && r.min_cgpa !== undefined ? String(r.min_cgpa) : '',
        min_10th_pct:
          r.min_10th_pct !== null && r.min_10th_pct !== undefined ? String(r.min_10th_pct) : '',
        min_12th_pct:
          r.min_12th_pct !== null && r.min_12th_pct !== undefined ? String(r.min_12th_pct) : '',
        max_active_backlogs:
          r.max_active_backlogs !== null && r.max_active_backlogs !== undefined
            ? String(r.max_active_backlogs)
            : '',
        allowed_branches: (r.allowed_branches || []).join(', '),
        allowed_passing_years: (r.allowed_passing_years || []).join(', '),
        allow_already_placed: r.allow_already_placed !== false,
        dream_offer_multiplier: String(r.dream_offer_multiplier ?? 1.5),
        any_of: (r.any_of || []).map((g) => ({
          min_cgpa: g.min_cgpa ?? '',
          min_10th_pct: g.min_10th_pct ?? '',
          min_12th_pct: g.min_12th_pct ?? '',
        })),
        custom_rules: (r.custom_rules || []).map((c) => ({
          field: c.field || '',
          op: c.op || '>=',
          value: Array.isArray(c.value) ? c.value.join(', ') : String(c.value ?? ''),
          label: c.label || '',
        })),
      }));
      setExtractWarnings(res.warnings || []);
      setExtractNotice(
        'Draft rules extracted from PDF. Review every field and set the deadline before saving.'
      );
    } catch (err) {
      setExtractError(
        err?.code === 'SCANNED_PDF_NO_TEXT'
          ? err.message || 'Scanned PDF contains no selectable text. Please enter rules manually.'
          : err?.message || 'Unable to extract rules from PDF. Please enter rules manually.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleSimulate = async () => {
    setSimError('');
    const ctcNum = Number(form.ctc_lpa);
    if (!form.ctc_lpa || Number.isNaN(ctcNum) || ctcNum <= 0) {
      setSimError('Enter a valid CTC (LPA) greater than 0 before running simulation.');
      return;
    }
    setSimulating(true);
    try {
      const rules = buildRulesPayload();
      const res = await apiRequest('/officer/drives/simulate', {
        method: 'POST',
        token: user.idToken,
        body: {
          ctc_lpa: ctcNum,
          rules,
          baseline_rules: baselineRules,
        },
      });
      setSimResult(res);
    } catch (err) {
      setSimError(err?.message || 'Unable to run What-If simulation.');
    } finally {
      setSimulating(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const payload = buildPayload();
      if (form.drive_id) {
        await apiRequest(`/officer/drives/${form.drive_id}`, {
          method: 'PUT',
          token: user.idToken,
          body: payload,
        });
        setNotice('Drive updated.');
      } else {
        await apiRequest('/officer/drives', {
          method: 'POST',
          token: user.idToken,
          body: payload,
        });
        setNotice('Drive saved as DRAFT.');
      }
      resetFormState();
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Unable to save drive.');
    } finally {
      setSaving(false);
    }
  };

  const handlePublish = async (driveId) => {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/officer/drives/${driveId}/publish`, {
        method: 'POST',
        token: user.idToken,
        body: {},
      });
      setNotice('Drive published to eligible students.');
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Unable to publish drive.');
    }
  };

  const handleConfirmClose = async () => {
    if (!closeModalDrive) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/officer/drives/${closeModalDrive.drive_id}/close`, {
        method: 'POST',
        token: user.idToken,
        body: {},
      });
      setNotice(`${closeModalDrive.company_name} marked as CLOSED.`);
      setCloseModalDrive(null);
      await loadAll();
    } catch (err) {
      setError(err?.message || 'Unable to close drive.');
      setCloseModalDrive(null);
    }
  };

  const visibleDrives = drives.filter((d) => statusFilter === 'ALL' || d.status === statusFilter);

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Placement Drives &amp; Rule Builder
          </h1>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            Draft drives from JD PDFs, test eligibility cutoffs with What-If simulation, and publish.
          </p>
        </div>
        {form.drive_id && (
          <button
            type="button"
            onClick={resetFormState}
            className="w-fit rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            New Drive Form
          </button>
        )}
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="space-y-3 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
              Configured Drives
            </h2>
            <div className="flex items-center gap-0.5 rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
              {['ALL', 'DRAFT', 'PUBLISHED', 'CLOSED'].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    statusFilter === tab
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <div className="space-y-3">
              <div className="h-24 animate-pulse rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
              <div className="h-24 animate-pulse rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
            </div>
          ) : visibleDrives.length === 0 ? (
            <div className="rounded-xl border border-dashed border-zinc-300 bg-white p-8 text-center text-xs text-zinc-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-400">
              {drives.length === 0
                ? 'No drives created yet. Use the rule builder form to create your first draft drive.'
                : `No ${statusFilter} drives found.`}
            </div>
          ) : (
            visibleDrives.map((d) => (
              <div
                key={d.drive_id}
                className="rounded-xl border border-zinc-200 bg-white p-4 transition-colors hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-zinc-900 dark:text-white">
                        {d.company_name}
                      </h3>
                      <StatusBadge status={d.status} />
                    </div>
                    <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                      {d.role} ·{' '}
                      <span className="font-semibold tabular-nums text-zinc-800 dark:text-zinc-200">
                        {d.ctc_lpa} LPA
                      </span>
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {d.status !== 'CLOSED' && (
                    <button
                      type="button"
                      onClick={() => loadDriveIntoForm(d)}
                      className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      Edit
                    </button>
                  )}
                  {d.pdf_s3_key && (
                    <button
                      type="button"
                      disabled={openingPdfId === d.drive_id}
                      onClick={() => handleViewJdPdf(d.drive_id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                    >
                      <FileText className="h-3 w-3" />
                      {openingPdfId === d.drive_id ? 'Opening...' : 'View JD PDF'}
                    </button>
                  )}
                  {d.status === 'DRAFT' && (
                    <button
                      type="button"
                      onClick={() => handlePublish(d.drive_id)}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                    >
                      <Send className="h-3 w-3" /> Publish
                    </button>
                  )}
                  {d.status === 'PUBLISHED' && (
                    <button
                      type="button"
                      onClick={() => setCloseModalDrive(d)}
                      className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50 dark:border-rose-800 dark:bg-zinc-950 dark:text-rose-300 dark:hover:bg-rose-950/50"
                    >
                      <Lock className="h-3 w-3" /> Close Drive
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </section>

        <section className="rounded-xl border border-zinc-200 bg-white p-5 sm:p-6 lg:col-span-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
              {form.drive_id ? 'Edit Drive' : 'Create Draft Drive'}
            </h2>
            {form.pdf_s3_key ? (
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-zinc-100 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  PDF attached
                </span>
                {form.drive_id && (
                  <button
                    type="button"
                    disabled={openingPdfId === form.drive_id}
                    onClick={() => handleViewJdPdf(form.drive_id)}
                    className="inline-flex items-center gap-1 rounded-md border border-zinc-300 bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                  >
                    {openingPdfId === form.drive_id ? 'Opening...' : 'Preview Saved JD PDF'}
                    <ExternalLink className="h-3 w-3" />
                  </button>
                )}
              </div>
            ) : (
              <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                No PDF attached (optional)
              </span>
            )}
          </div>

          <div className="mt-4 rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-semibold text-zinc-900 dark:text-white">
                  Company PDF Auto-Fill (Draft Rules)
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                  Upload a digital company JD PDF (max 5 MB) to pre-fill draft criteria for review.
                </p>
              </div>
              <label className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800">
                <FileUp className="h-3.5 w-3.5" />
                <span>{extracting ? 'Extracting rules...' : 'Upload JD PDF'}</span>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  disabled={extracting}
                  onChange={handlePdfUploadAndExtract}
                  aria-label="Upload Company JD PDF"
                  className="sr-only"
                />
              </label>
            </div>

            {extractError && (
              <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
                <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                <span>{extractError}</span>
              </div>
            )}

            {extractNotice && (
              <div className="mt-2.5 flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{extractNotice}</span>
              </div>
            )}

            {extractWarnings.length > 0 && (
              <ul className="mt-2 list-disc space-y-0.5 pl-5 text-[11px] text-amber-800 dark:text-amber-300">
                {extractWarnings.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
            )}
          </div>

          <form onSubmit={handleSave} className="mt-5 space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Company name
                </label>
                <input
                  type="text"
                  required
                  value={form.company_name}
                  onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Role
                </label>
                <input
                  type="text"
                  required
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  CTC (LPA)
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="0.1"
                  required
                  value={form.ctc_lpa}
                  onChange={(e) => setForm({ ...form, ctc_lpa: e.target.value })}
                  className={`${INPUT_CLASS} tabular-nums`}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Location
                </label>
                <input
                  type="text"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Application deadline
                </label>
                <input
                  type="datetime-local"
                  required
                  value={form.deadline}
                  onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
            </div>

            <div className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                Eligibility Rules
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Min CGPA
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.min_cgpa}
                    onChange={(e) => setForm({ ...form, min_cgpa: e.target.value })}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Max Backlogs
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={form.max_active_backlogs}
                    onChange={(e) => setForm({ ...form, max_active_backlogs: e.target.value })}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Min 10th %
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.min_10th_pct}
                    onChange={(e) => setForm({ ...form, min_10th_pct: e.target.value })}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Min 12th %
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.min_12th_pct}
                    onChange={(e) => setForm({ ...form, min_12th_pct: e.target.value })}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Allowed Branches (comma-separated, blank or ALL = all)
                  </label>
                  <input
                    type="text"
                    placeholder="ALL or CSE, IT, ECE"
                    value={form.allowed_branches}
                    onChange={(e) => setForm({ ...form, allowed_branches: e.target.value })}
                    className={`${INPUT_CLASS} uppercase`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Allowed Passing Years (comma-separated, blank = all)
                  </label>
                  <input
                    type="text"
                    placeholder="2026"
                    value={form.allowed_passing_years}
                    onChange={(e) => setForm({ ...form, allowed_passing_years: e.target.value })}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
                <label className="flex items-center gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  <input
                    type="checkbox"
                    checked={form.allow_already_placed}
                    onChange={(e) => setForm({ ...form, allow_already_placed: e.target.checked })}
                    className="h-4 w-4 rounded border-zinc-300 text-zinc-900"
                  />
                  Allow placed students (Dream-Offer)
                </label>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Dream-Offer Multiplier
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    value={form.dream_offer_multiplier}
                    onChange={(e) => setForm({ ...form, dream_offer_multiplier: e.target.value })}
                    className={`${INPUT_CLASS} tabular-nums`}
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Alternative Criteria Groups (`any_of`)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      any_of: [...form.any_of, { min_cgpa: '', min_10th_pct: '', min_12th_pct: '' }],
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-zinc-900 hover:underline dark:text-zinc-100"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Group
                </button>
              </div>
              {form.any_of.map((grp, idx) => (
                <div
                  key={idx}
                  className="mt-2 grid grid-cols-4 gap-2 rounded-lg border border-zinc-200 p-2.5 dark:border-zinc-800"
                >
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Min CGPA"
                    value={grp.min_cgpa}
                    onChange={(e) => {
                      const next = form.any_of.map((item, i) =>
                        i === idx ? { ...item, min_cgpa: e.target.value } : item
                      );
                      setForm({ ...form, any_of: next });
                    }}
                    className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Min 10th %"
                    value={grp.min_10th_pct}
                    onChange={(e) => {
                      const next = form.any_of.map((item, i) =>
                        i === idx ? { ...item, min_10th_pct: e.target.value } : item
                      );
                      setForm({ ...form, any_of: next });
                    }}
                    className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                  <input
                    type="number"
                    step="0.01"
                    placeholder="Min 12th %"
                    value={grp.min_12th_pct}
                    onChange={(e) => {
                      const next = form.any_of.map((item, i) =>
                        i === idx ? { ...item, min_12th_pct: e.target.value } : item
                      );
                      setForm({ ...form, any_of: next });
                    }}
                    className="rounded-md border border-zinc-300 bg-white px-2 py-1 text-xs dark:border-zinc-700 dark:bg-zinc-950"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm({ ...form, any_of: form.any_of.filter((_, i) => i !== idx) })
                    }
                    className="inline-flex items-center justify-center rounded-md border border-zinc-200 text-rose-600 hover:bg-rose-50 dark:border-zinc-700 dark:hover:bg-rose-950/50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  Custom Rules
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setForm({
                      ...form,
                      custom_rules: [
                        ...form.custom_rules,
                        {
                          field: customFields[0]?.field_key || '',
                          op: '<=',
                          value: '',
                          label: '',
                        },
                      ],
                    })
                  }
                  className="inline-flex items-center gap-1 text-xs font-medium text-zinc-900 hover:underline dark:text-zinc-100"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Custom Rule
                </button>
              </div>
              {form.custom_rules.map((cr, idx) => (
                <div
                  key={idx}
                  className="mt-2 grid grid-cols-1 gap-2 rounded-lg border border-zinc-200 p-2.5 sm:grid-cols-12 dark:border-zinc-800"
                >
                  <input
                    type="text"
                    list="custom-fields-list"
                    placeholder="field_key"
                    value={cr.field}
                    onChange={(e) => {
                      const next = form.custom_rules.map((item, i) =>
                        i === idx ? { ...item, field: e.target.value } : item
                      );
                      setForm({ ...form, custom_rules: next });
                    }}
                    className="rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs sm:col-span-3 dark:border-zinc-700 dark:bg-zinc-950"
                  />
                  <div className="sm:col-span-2">
                    <SelectMenu
                      ariaLabel={`Custom rule operator ${idx + 1}`}
                      size="sm"
                      value={cr.op}
                      onChange={(val) => {
                        const next = form.custom_rules.map((item, i) =>
                          i === idx ? { ...item, op: val } : item
                        );
                        setForm({ ...form, custom_rules: next });
                      }}
                      options={CUSTOM_OP_OPTIONS}
                    />
                  </div>
                  <input
                    type="text"
                    placeholder="Value"
                    value={cr.value}
                    onChange={(e) => {
                      const next = form.custom_rules.map((item, i) =>
                        i === idx ? { ...item, value: e.target.value } : item
                      );
                      setForm({ ...form, custom_rules: next });
                    }}
                    className="rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-2 dark:border-zinc-700 dark:bg-zinc-950"
                  />
                  <input
                    type="text"
                    placeholder="Reason label"
                    value={cr.label}
                    onChange={(e) => {
                      const next = form.custom_rules.map((item, i) =>
                        i === idx ? { ...item, label: e.target.value } : item
                      );
                      setForm({ ...form, custom_rules: next });
                    }}
                    className="rounded-md border border-zinc-300 bg-white px-2.5 py-1.5 text-xs sm:col-span-4 dark:border-zinc-700 dark:bg-zinc-950"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        custom_rules: form.custom_rules.filter((_, i) => i !== idx),
                      })
                    }
                    className="inline-flex items-center justify-center rounded-md border border-zinc-200 py-1.5 text-rose-600 hover:bg-rose-50 sm:col-span-1 dark:border-zinc-700 dark:hover:bg-rose-950/50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <datalist id="custom-fields-list">
                {customFields.map((cf) => (
                  <option key={cf.field_key} value={cf.field_key}>
                    {cf.label} ({cf.field_type})
                  </option>
                ))}
              </datalist>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-700 dark:text-zinc-200">
                    What-If Eligibility Simulator
                  </h3>
                  <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                    Preview how many verified students qualify under these rules without saving.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSimulate}
                  disabled={simulating}
                  className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  <span>{simulating ? 'Simulating...' : 'Run What-If Simulation'}</span>
                </button>
              </div>

              {simError && (
                <div className="mt-3 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
                  <AlertCircle className="h-3.5 w-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                  <span>{simError}</span>
                </div>
              )}

              {simResult && (
                <div className="mt-3 space-y-2.5 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                  <div className="grid gap-2.5 sm:grid-cols-3">
                    <div className="rounded-lg border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Eligible Verified
                      </p>
                      <p className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-900 dark:text-white">
                        {simResult.simulated_eligible_count} / {simResult.total_verified_students}
                      </p>
                    </div>
                    <div className="rounded-lg border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        Baseline Eligible
                      </p>
                      <p className="mt-0.5 text-sm font-semibold tabular-nums text-zinc-900 dark:text-white">
                        {simResult.baseline_eligible_count}
                      </p>
                    </div>
                    <div className="rounded-lg border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">Impact Delta</p>
                      <p
                        className={`mt-0.5 text-sm font-semibold tabular-nums ${
                          simResult.delta > 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : simResult.delta < 0
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-zinc-700 dark:text-zinc-300'
                        }`}
                      >
                        {simResult.delta > 0 ? `+${simResult.delta}` : simResult.delta}
                      </p>
                    </div>
                  </div>

                  {Object.keys(simResult.branch_breakdown || {}).length === 0 ? (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400">
                      0 verified students qualify under these rules.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {Object.entries(simResult.branch_breakdown)
                        .sort(([a], [b]) => a.localeCompare(b))
                        .map(([branch, count]) => (
                          <span
                            key={branch}
                            className="rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-700 tabular-nums dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200"
                          >
                            {branch}: {count}
                          </span>
                        ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
              >
                {saving ? 'Saving...' : form.drive_id ? 'Save Changes' : 'Save Draft Drive'}
              </button>
            </div>
          </form>
        </section>
      </div>

      {closeModalDrive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
                  Close {closeModalDrive.company_name}?
                </h2>
                <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-300">
                  Closing this drive blocks new student applications immediately. Round updates and
                  offer acceptance or decline actions will continue to work.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCloseModalDrive(null)}
                className="rounded-lg border border-zinc-300 bg-white px-3.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClose}
                className="rounded-lg bg-rose-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-rose-800"
              >
                Confirm Close Drive
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
