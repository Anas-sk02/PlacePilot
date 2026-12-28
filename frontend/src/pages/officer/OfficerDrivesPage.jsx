import { AlertCircle, AlertTriangle, CheckCircle2, Lock, Plus, Send, Trash2 } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import AppShell from '../../components/AppShell';
import StatusBadge from '../../components/StatusBadge';

const EMPTY_FORM = {
  drive_id: null,
  company_name: '',
  role: '',
  ctc_lpa: '',
  location: '',
  deadline: '',
  description: '',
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

export default function OfficerDrivesPage() {
  const { user } = useAuth();
  const [drives, setDrives] = useState([]);
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [customFields, setCustomFields] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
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
    setError('');
    setNotice('');
  };

  const buildPayload = () => {
    const deadlineIso = form.deadline ? new Date(form.deadline).toISOString() : '';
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
      company_name: form.company_name.trim(),
      role: form.role.trim(),
      ctc_lpa: Number(form.ctc_lpa),
      location: form.location.trim(),
      description: form.description.trim(),
      deadline: deadlineIso,
      rules: {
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
      },
    };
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
      setForm(EMPTY_FORM);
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

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Placement Drives &amp; Rule Builder
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Create draft drives, configure eligibility rules, publish to students, or close completed drives.
          </p>
        </div>
        {form.drive_id && (
          <button
            type="button"
            onClick={() => setForm(EMPTY_FORM)}
            className="w-fit rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            New Drive Form
          </button>
        )}
      </div>

      {error && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
          <span>{notice}</span>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <section className="space-y-3 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-900">Configured Drives</h2>
            <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-0.5">
              {['ALL', 'DRAFT', 'PUBLISHED', 'CLOSED'].map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setStatusFilter(tab)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium ${
                    statusFilter === tab
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>
          {loading ? (
            <div className="space-y-3">
              <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
              <div className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white" />
            </div>
          ) : drives.filter((d) => statusFilter === 'ALL' || d.status === statusFilter).length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
              {drives.length === 0
                ? 'No drives created yet. Use the rule builder form to create your first draft drive.'
                : `No ${statusFilter} drives found.`}
            </div>
          ) : (
            drives
              .filter((d) => statusFilter === 'ALL' || d.status === statusFilter)
              .map((d) => (
              <div
                key={d.drive_id}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">{d.company_name}</h3>
                      <StatusBadge status={d.status} />
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {d.role} · <span className="tabular-nums font-medium">{d.ctc_lpa} LPA</span>
                    </p>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  {d.status !== 'CLOSED' && (
                    <button
                      type="button"
                      onClick={() => loadDriveIntoForm(d)}
                      className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Edit
                    </button>
                  )}
                  {d.status === 'DRAFT' && (
                    <button
                      type="button"
                      onClick={() => handlePublish(d.drive_id)}
                      className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-800"
                    >
                      <Send className="h-3 w-3" /> Publish
                    </button>
                  )}
                  {d.status === 'PUBLISHED' && (
                    <button
                      type="button"
                      onClick={() => setCloseModalDrive(d)}
                      className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-white px-2.5 py-1 text-xs font-medium text-rose-700 hover:bg-rose-50"
                    >
                      <Lock className="h-3 w-3" /> Close Drive
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6 lg:col-span-3">
          <h2 className="text-base font-semibold text-slate-900">
            {form.drive_id ? 'Edit Drive' : 'Create Draft Drive'}
          </h2>
          <form onSubmit={handleSave} className="mt-4 space-y-5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-medium text-slate-700">Company name</label>
                <input
                  type="text"
                  required
                  value={form.company_name}
                  onChange={(e) => setForm({ ...form, company_name: e.target.value })}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Role</label>
                <input
                  type="text"
                  required
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">CTC (LPA)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.1"
                  required
                  value={form.ctc_lpa}
                  onChange={(e) => setForm({ ...form, ctc_lpa: e.target.value })}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 tabular-nums text-xs focus:border-indigo-600 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">Location</label>
                <input
                  type="text"
                  value={form.location}
                  onChange={(e) => setForm({ ...form, location: e.target.value })}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-600 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Application deadline</label>
                <input
                  type="datetime-local"
                  required
                  value={form.deadline}
                  onChange={(e) => setForm({ ...form, deadline: e.target.value })}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-600 focus:outline-none"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Eligibility Rules
              </h3>
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700">Min CGPA</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.min_cgpa}
                    onChange={(e) => setForm({ ...form, min_cgpa: e.target.value })}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-1.5 tabular-nums text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Max Backlogs</label>
                  <input
                    type="number"
                    min="0"
                    value={form.max_active_backlogs}
                    onChange={(e) => setForm({ ...form, max_active_backlogs: e.target.value })}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-1.5 tabular-nums text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Min 10th %</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.min_10th_pct}
                    onChange={(e) => setForm({ ...form, min_10th_pct: e.target.value })}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-1.5 tabular-nums text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">Min 12th %</label>
                  <input
                    type="number"
                    step="0.01"
                    value={form.min_12th_pct}
                    onChange={(e) => setForm({ ...form, min_12th_pct: e.target.value })}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-1.5 tabular-nums text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Allowed Branches (comma-separated, blank = all)
                  </label>
                  <input
                    type="text"
                    placeholder="CSE, IT, ECE"
                    value={form.allowed_branches}
                    onChange={(e) => setForm({ ...form, allowed_branches: e.target.value })}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs uppercase"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Allowed Passing Years (comma-separated, blank = all)
                  </label>
                  <input
                    type="text"
                    placeholder="2026"
                    value={form.allowed_passing_years}
                    onChange={(e) => setForm({ ...form, allowed_passing_years: e.target.value })}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-1.5 tabular-nums text-xs"
                  />
                </div>
                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={form.allow_already_placed}
                    onChange={(e) => setForm({ ...form, allow_already_placed: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-700"
                  />
                  Allow placed students (Dream-Offer)
                </label>
                <div>
                  <label className="block text-xs font-medium text-slate-700">
                    Dream-Offer Multiplier
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="1"
                    value={form.dream_offer_multiplier}
                    onChange={(e) => setForm({ ...form, dream_offer_multiplier: e.target.value })}
                    className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-1.5 tabular-nums text-xs"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-slate-200 pt-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">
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
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-800"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Group
                </button>
              </div>
              {form.any_of.map((grp, idx) => (
                <div key={idx} className="mt-2 grid grid-cols-4 gap-2 rounded-lg border border-slate-200 p-2.5">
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
                    className="rounded border border-slate-300 px-2 py-1 text-xs"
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
                    className="rounded border border-slate-300 px-2 py-1 text-xs"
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
                    className="rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm({ ...form, any_of: form.any_of.filter((_, i) => i !== idx) })
                    }
                    className="inline-flex items-center justify-center rounded border border-slate-200 text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>

            <div className="border-t border-slate-200 pt-4">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-700">Custom Rules</span>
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
                  className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:text-indigo-800"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Custom Rule
                </button>
              </div>
              {form.custom_rules.map((cr, idx) => (
                <div key={idx} className="mt-2 grid grid-cols-5 gap-2 rounded-lg border border-slate-200 p-2.5">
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
                    className="rounded border border-slate-300 px-2 py-1 font-mono text-xs"
                  />
                  <select
                    value={cr.op}
                    onChange={(e) => {
                      const next = form.custom_rules.map((item, i) =>
                        i === idx ? { ...item, op: e.target.value } : item
                      );
                      setForm({ ...form, custom_rules: next });
                    }}
                    className="rounded border border-slate-300 px-2 py-1 text-xs"
                  >
                    <option value=">=">&gt;=</option>
                    <option value="<=">&lt;=</option>
                    <option value="==">==</option>
                    <option value="!=">!=</option>
                    <option value="in">in</option>
                  </select>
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
                    className="rounded border border-slate-300 px-2 py-1 text-xs"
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
                    className="rounded border border-slate-300 px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setForm({
                        ...form,
                        custom_rules: form.custom_rules.filter((_, i) => i !== idx),
                      })
                    }
                    className="inline-flex items-center justify-center rounded border border-slate-200 text-rose-600 hover:bg-rose-50"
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

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-indigo-700 px-4 py-2 text-xs font-medium text-white hover:bg-indigo-800 disabled:opacity-60"
              >
                {saving ? 'Saving...' : form.drive_id ? 'Save Changes' : 'Save Draft Drive'}
              </button>
            </div>
          </form>
        </section>
      </div>

      {closeModalDrive && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Close {closeModalDrive.company_name}?
                </h2>
                <p className="mt-2 text-xs text-slate-600">
                  Closing this drive blocks new student applications immediately. Round updates and
                  offer acceptance or decline actions will continue to work.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCloseModalDrive(null)}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmClose}
                className="rounded-lg bg-rose-700 px-4 py-2 text-xs font-medium text-white hover:bg-rose-800"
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
