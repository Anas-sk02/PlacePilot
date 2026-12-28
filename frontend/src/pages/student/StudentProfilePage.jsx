import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FileText,
  Lock,
  Upload,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest, uploadPdfToPresignedUrl } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import AppShell from '../../components/AppShell';
import StatusBadge from '../../components/StatusBadge';

const MAX_PDF_BYTES = 5 * 1024 * 1024;

function toFormState(profile, customFields) {
  const customAttrs = {};
  for (const field of customFields) {
    const raw = profile.custom_attributes?.[field.field_key];
    if (field.field_type === 'boolean') {
      customAttrs[field.field_key] = Boolean(raw);
    } else {
      customAttrs[field.field_key] = raw ?? '';
    }
  }

  return {
    name: profile.name || '',
    roll_no: profile.roll_no || '',
    branch: profile.branch || '',
    passing_year: profile.passing_year ?? '',
    cgpa: profile.cgpa ?? '',
    tenth_pct: profile.tenth_pct ?? '',
    twelfth_pct: profile.twelfth_pct ?? '',
    active_backlogs: profile.active_backlogs ?? '',
    resume_s3_key: profile.resume_s3_key || null,
    marksheet_s3_key: profile.marksheet_s3_key || null,
    custom_attributes: customAttrs,
  };
}

export default function StudentProfilePage() {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [customFields, setCustomFields] = useState([]);
  const [form, setForm] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState({ resume: false, marksheet: false });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/me', { token: user.idToken });
      setProfile(data.profile);
      setCustomFields(data.custom_fields || []);
      setForm(toFormState(data.profile, data.custom_fields || []));
    } catch (err) {
      setError(err?.message || 'Unable to load your profile.');
    } finally {
      setLoading(false);
    }
  }, [user.idToken]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  const willResetVerification = useMemo(() => {
    if (!profile || !form || profile.verification_status !== 'VERIFIED') {
      return false;
    }
    const compare = (a, b) => String(a ?? '').trim() !== String(b ?? '').trim();
    if (
      compare(profile.name, form.name) ||
      compare((profile.branch || '').toUpperCase(), form.branch.trim().toUpperCase()) ||
      compare(profile.passing_year, form.passing_year) ||
      compare(profile.cgpa, form.cgpa) ||
      compare(profile.tenth_pct, form.tenth_pct) ||
      compare(profile.twelfth_pct, form.twelfth_pct) ||
      compare(profile.active_backlogs, form.active_backlogs) ||
      compare(profile.marksheet_s3_key, form.marksheet_s3_key)
    ) {
      return true;
    }
    for (const field of customFields) {
      const oldVal = profile.custom_attributes?.[field.field_key] ?? (field.field_type === 'boolean' ? false : '');
      const newVal = form.custom_attributes?.[field.field_key] ?? (field.field_type === 'boolean' ? false : '');
      if (String(oldVal) !== String(newVal)) {
        return true;
      }
    }
    return false;
  }, [profile, form, customFields]);

  const handleFileUpload = async (fileType, file) => {
    if (!file) return;
    setError('');
    setNotice('');
    if (file.type !== 'application/pdf') {
      setError('Only PDF files are accepted.');
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      setError('PDF file size must be 5 MB or less.');
      return;
    }

    setUploading((prev) => ({ ...prev, [fileType]: true }));
    try {
      const { upload_url, s3_key } = await apiRequest('/me/upload-url', {
        method: 'POST',
        token: user.idToken,
        body: {
          file_type: fileType,
          content_type: 'application/pdf',
          file_size: file.size,
        },
      });
      await uploadPdfToPresignedUrl(upload_url, file);
      const keyField = fileType === 'resume' ? 'resume_s3_key' : 'marksheet_s3_key';
      setForm((prev) => ({ ...prev, [keyField]: s3_key }));
      setNotice(
        fileType === 'resume'
          ? 'Resume uploaded. Click Save profile to attach it (does not reset verification).'
          : 'Marksheet uploaded. Click Save profile to apply.'
      );
    } catch (err) {
      setError(err?.message || `Failed to upload ${fileType}.`);
    } finally {
      setUploading((prev) => ({ ...prev, [fileType]: false }));
    }
  };

  const handlePreviewFile = async (fileType) => {
    setError('');
    try {
      const { download_url } = await apiRequest(`/me/file-url?type=${fileType}`, {
        token: user.idToken,
      });
      window.open(download_url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err?.message || `Unable to open ${fileType}.`);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);

    try {
      const customPayload = {};
      for (const field of customFields) {
        const val = form.custom_attributes[field.field_key];
        if (field.field_type === 'boolean') {
          customPayload[field.field_key] = Boolean(val);
        } else if (val !== '' && val !== null && val !== undefined) {
          customPayload[field.field_key] = field.field_type === 'number' ? Number(val) : String(val);
        }
      }

      const payload = {
        name: form.name.trim(),
        branch: form.branch.trim() ? form.branch.trim().toUpperCase() : null,
        passing_year: form.passing_year !== '' ? Number(form.passing_year) : null,
        cgpa: form.cgpa !== '' ? Number(form.cgpa) : null,
        tenth_pct: form.tenth_pct !== '' ? Number(form.tenth_pct) : null,
        twelfth_pct: form.twelfth_pct !== '' ? Number(form.twelfth_pct) : null,
        active_backlogs: form.active_backlogs !== '' ? Number(form.active_backlogs) : null,
        resume_s3_key: form.resume_s3_key,
        marksheet_s3_key: form.marksheet_s3_key,
        custom_attributes: customPayload,
      };

      if (!profile.roll_no && form.roll_no.trim()) {
        payload.roll_no = form.roll_no.trim().toUpperCase();
      }

      const res = await apiRequest('/me', {
        method: 'PUT',
        token: user.idToken,
        body: payload,
      });
      setProfile(res.profile);
      setForm(toFormState(res.profile, customFields));
      setNotice(
        res.verification_reset
          ? 'Profile saved. Your verification status was reset to PENDING for Officer review.'
          : 'Profile saved successfully.'
      );
    } catch (err) {
      setError(err?.message || 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Student Profile &amp; Documents
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Complete your verified academic record and private PDF uploads before applying to drives.
          </p>
        </div>
        {profile && (
          <div className="flex items-center gap-2">
            <StatusBadge status={profile.verification_status} />
            {profile.placed_status && (
              <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                Placed ({profile.highest_ctc_lpa} LPA)
              </span>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-6">
          <div className="h-5 w-48 animate-pulse rounded bg-slate-200" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="h-10 animate-pulse rounded bg-slate-100" />
            <div className="h-10 animate-pulse rounded bg-slate-100" />
            <div className="h-10 animate-pulse rounded bg-slate-100" />
            <div className="h-10 animate-pulse rounded bg-slate-100" />
          </div>
        </div>
      ) : error && !profile ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-800">
          <p className="font-medium">{error}</p>
          <button
            type="button"
            onClick={loadProfile}
            className="mt-3 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-50"
          >
            Retry
          </button>
        </div>
      ) : (
        profile &&
        form && (
          <div className="space-y-6">
            {profile.verification_status === 'PENDING' && (
              <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <p>Your profile is awaiting Placement Officer verification.</p>
              </div>
            )}

            {profile.verification_status === 'VERIFIED' && (
              <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <p>
                  Verified by Placement Officer. Editing academic details or uploading a new marksheet
                  resets verification to PENDING. Updating your resume does not reset verification.
                </p>
              </div>
            )}

            {profile.verification_status === 'REJECTED' && (
              <div className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div>
                  <p className="font-medium">Verification rejected</p>
                  <p className="mt-0.5 text-rose-800">
                    {profile.verification_remarks || 'Please review your academic records and marksheet.'}{' '}
                    Update your details and save to re-submit.
                  </p>
                </div>
              </div>
            )}

            {error && (
              <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <p>{error}</p>
              </div>
            )}

            {notice && (
              <div className="flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <p>{notice}</p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-6">
              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
                <h2 className="text-base font-semibold text-slate-900">Academic Details</h2>
                <p className="mt-1 text-xs text-slate-500">
                  All fields below are required before applying to placement drives.
                </p>

                <div className="mt-5 grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="name" className="block text-sm font-medium text-slate-700">
                      Full name
                    </label>
                    <input
                      id="name"
                      type="text"
                      required
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                    />
                  </div>

                  <div>
                    <label htmlFor="email" className="block text-sm font-medium text-slate-700">
                      Email
                    </label>
                    <input
                      id="email"
                      type="email"
                      disabled
                      value={profile.email}
                      className="mt-1.5 block w-full cursor-not-allowed rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="roll_no" className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
                      Roll number
                      {profile.roll_no && <Lock className="h-3.5 w-3.5 text-slate-400" />}
                    </label>
                    <input
                      id="roll_no"
                      type="text"
                      disabled={Boolean(profile.roll_no)}
                      value={form.roll_no}
                      onChange={(e) => setForm({ ...form, roll_no: e.target.value })}
                      placeholder="e.g. 22CSE104"
                      className={`mt-1.5 block w-full rounded-lg border px-3 py-2 font-mono text-sm uppercase focus:outline-none ${
                        profile.roll_no
                          ? 'cursor-not-allowed border-slate-200 bg-slate-50 text-slate-500'
                          : 'border-slate-300 bg-white focus:border-indigo-600 focus:ring-2 focus:ring-indigo-600/15'
                      }`}
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      {profile.roll_no
                        ? 'Locked once set. Contact your Placement Officer if a correction is needed.'
                        : 'Must be unique. Once saved, only an Officer can modify it.'}
                    </p>
                  </div>

                  <div>
                    <label htmlFor="branch" className="block text-sm font-medium text-slate-700">
                      Branch
                    </label>
                    <input
                      id="branch"
                      type="text"
                      value={form.branch}
                      onChange={(e) => setForm({ ...form, branch: e.target.value })}
                      placeholder="e.g. CSE"
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                    />
                  </div>

                  <div>
                    <label htmlFor="passing_year" className="block text-sm font-medium text-slate-700">
                      Passing year
                    </label>
                    <input
                      id="passing_year"
                      type="number"
                      min={2000}
                      max={2100}
                      value={form.passing_year}
                      onChange={(e) => setForm({ ...form, passing_year: e.target.value })}
                      placeholder="2026"
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums text-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                    />
                  </div>

                  <div>
                    <label htmlFor="cgpa" className="block text-sm font-medium text-slate-700">
                      CGPA (0 - 10)
                    </label>
                    <input
                      id="cgpa"
                      type="number"
                      step="0.01"
                      min={0}
                      max={10}
                      value={form.cgpa}
                      onChange={(e) => setForm({ ...form, cgpa: e.target.value })}
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums text-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                    />
                  </div>

                  <div>
                    <label htmlFor="tenth_pct" className="block text-sm font-medium text-slate-700">
                      10th percentage
                    </label>
                    <input
                      id="tenth_pct"
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      value={form.tenth_pct}
                      onChange={(e) => setForm({ ...form, tenth_pct: e.target.value })}
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums text-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                    />
                  </div>

                  <div>
                    <label htmlFor="twelfth_pct" className="block text-sm font-medium text-slate-700">
                      12th percentage
                    </label>
                    <input
                      id="twelfth_pct"
                      type="number"
                      step="0.01"
                      min={0}
                      max={100}
                      value={form.twelfth_pct}
                      onChange={(e) => setForm({ ...form, twelfth_pct: e.target.value })}
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums text-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                    />
                  </div>

                  <div>
                    <label htmlFor="active_backlogs" className="block text-sm font-medium text-slate-700">
                      Active backlogs
                    </label>
                    <input
                      id="active_backlogs"
                      type="number"
                      min={0}
                      max={50}
                      value={form.active_backlogs}
                      onChange={(e) => setForm({ ...form, active_backlogs: e.target.value })}
                      className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums text-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                    />
                  </div>
                </div>
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
                <h2 className="text-base font-semibold text-slate-900">Additional Institutional Fields</h2>
                {customFields.length === 0 ? (
                  <p className="mt-2 text-sm text-slate-500">
                    No custom fields have been defined by your Placement Officer.
                  </p>
                ) : (
                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    {customFields.map((field) => {
                      const val = form.custom_attributes[field.field_key];
                      if (field.field_type === 'boolean') {
                        return (
                          <label
                            key={field.field_key}
                            className="flex items-center gap-2.5 rounded-lg border border-slate-200 px-3.5 py-2.5 text-sm text-slate-700"
                          >
                            <input
                              type="checkbox"
                              checked={Boolean(val)}
                              onChange={(e) =>
                                setForm({
                                  ...form,
                                  custom_attributes: {
                                    ...form.custom_attributes,
                                    [field.field_key]: e.target.checked,
                                  },
                                })
                              }
                              className="h-4 w-4 rounded border-slate-300 text-indigo-700 focus:ring-indigo-600"
                            />
                            <span>{field.label}</span>
                          </label>
                        );
                      }
                      return (
                        <div key={field.field_key}>
                          <label
                            htmlFor={`cf_${field.field_key}`}
                            className="block text-sm font-medium text-slate-700"
                          >
                            {field.label}
                            {field.required && <span className="ml-0.5 text-rose-600">*</span>}
                          </label>
                          <input
                            id={`cf_${field.field_key}`}
                            type={field.field_type === 'number' ? 'number' : 'text'}
                            required={Boolean(field.required)}
                            value={val ?? ''}
                            onChange={(e) =>
                              setForm({
                                ...form,
                                custom_attributes: {
                                  ...form.custom_attributes,
                                  [field.field_key]: e.target.value,
                                },
                              })
                            }
                            className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-indigo-600 focus:outline-none focus:ring-2 focus:ring-indigo-600/15"
                          />
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
                <h2 className="text-base font-semibold text-slate-900">Private Documents (PDF, max 5 MB)</h2>
                <p className="mt-1 text-xs text-slate-500">
                  Files are stored privately in Amazon S3 and opened with 5-minute temporary links.
                </p>

                <div className="mt-4 grid gap-4 sm:grid-cols-2">
                  <div className="rounded-lg border border-slate-200 p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-slate-500" />
                        <span className="text-sm font-medium text-slate-900">Marksheet PDF</span>
                      </div>
                      {profile.marksheet_s3_key && (
                        <button
                          type="button"
                          onClick={() => handlePreviewFile('marksheet')}
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-800"
                        >
                          Preview <ExternalLink className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {form.marksheet_s3_key !== profile.marksheet_s3_key
                        ? 'New marksheet staged — click Save profile to submit.'
                        : form.marksheet_s3_key
                          ? 'Marksheet attached.'
                          : 'No marksheet uploaded yet.'}
                    </p>
                    <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5" />
                      {uploading.marksheet ? 'Uploading...' : 'Upload Marksheet PDF'}
                      <input
                        type="file"
                        accept="application/pdf"
                        disabled={uploading.marksheet}
                        onChange={(e) => handleFileUpload('marksheet', e.target.files?.[0])}
                        className="sr-only"
                      />
                    </label>
                  </div>

                  <div className="rounded-lg border border-slate-200 p-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-slate-500" />
                        <span className="text-sm font-medium text-slate-900">Resume PDF</span>
                      </div>
                      {profile.resume_s3_key && (
                        <button
                          type="button"
                          onClick={() => handlePreviewFile('resume')}
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-800"
                        >
                          Preview <ExternalLink className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      {form.resume_s3_key
                        ? 'Resume attached. Updating resume preserves verification.'
                        : 'No resume uploaded yet.'}
                    </p>
                    <label className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                      <Upload className="h-3.5 w-3.5" />
                      {uploading.resume ? 'Uploading...' : 'Upload Resume PDF'}
                      <input
                        type="file"
                        accept="application/pdf"
                        disabled={uploading.resume}
                        onChange={(e) => handleFileUpload('resume', e.target.files?.[0])}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>
              </section>

              {willResetVerification && (
                <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <p>
                    Saving these academic or marksheet changes will reset your verification status to
                    PENDING.
                  </p>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-indigo-700 px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? 'Saving profile...' : 'Save profile'}
                </button>
              </div>
            </form>
          </div>
        )
      )}
    </AppShell>
  );
}
