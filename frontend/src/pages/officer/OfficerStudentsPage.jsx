import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import AppShell from '../../components/AppShell';
import SelectMenu from '../../components/SelectMenu';
import StatusBadge from '../../components/StatusBadge';

const TABS = ['PENDING', 'VERIFIED', 'REJECTED', 'ALL'];
const FIELD_TYPE_OPTIONS = [
  { value: 'number', label: 'number' },
  { value: 'text', label: 'text' },
  { value: 'boolean', label: 'boolean' },
];

export default function OfficerStudentsPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('PENDING');
  const [search, setSearch] = useState('');
  const [students, setStudents] = useState([]);
  const [customFields, setCustomFields] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [showFieldsPanel, setShowFieldsPanel] = useState(false);
  const [newField, setNewField] = useState({
    field_key: '',
    label: '',
    field_type: 'number',
    required: false,
  });

  const [selectedStudent, setSelectedStudent] = useState(null);
  const [remarks, setRemarks] = useState('');
  const [rollInput, setRollInput] = useState('');
  const [rollReason, setRollReason] = useState('');
  const [modalError, setModalError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(
    async (statusFilter = activeTab) => {
      setLoading(true);
      setError('');
      try {
        const [stuRes, cfRes] = await Promise.all([
          apiRequest(`/officer/students?status=${statusFilter}`, { token: user.idToken }),
          apiRequest('/officer/custom-fields', { token: user.idToken }),
        ]);
        setStudents(stuRes.students || []);
        setCustomFields(cfRes.custom_fields || []);
      } catch (err) {
        setError(err?.message || 'Unable to load verification queue.');
      } finally {
        setLoading(false);
      }
    },
    [activeTab, user.idToken]
  );

  useEffect(() => {
    loadData(activeTab);
  }, [activeTab, loadData]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return students;
    return students.filter((s) => {
      const hay = `${s.roll_no || ''} ${s.name || ''} ${s.email || ''} ${s.branch || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [students, search]);

  const handleCreateCustomField = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await apiRequest('/officer/custom-fields', {
        method: 'POST',
        token: user.idToken,
        body: newField,
      });
      setNewField({ field_key: '', label: '', field_type: 'number', required: false });
      setNotice('Custom field added.');
      loadData(activeTab);
    } catch (err) {
      setError(err?.message || 'Unable to create custom field.');
    }
  };

  const handleDeleteCustomField = async (fieldKey) => {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/officer/custom-fields/${fieldKey}`, {
        method: 'DELETE',
        token: user.idToken,
      });
      setNotice(`Deleted custom field '${fieldKey}'.`);
      loadData(activeTab);
    } catch (err) {
      setError(err?.message || 'Unable to delete custom field.');
    }
  };

  const openModal = (student) => {
    setSelectedStudent(student);
    setRemarks(student.verification_remarks || '');
    setRollInput(student.roll_no || '');
    setRollReason('');
    setModalError('');
  };

  const handlePreviewStudentFile = async (studentId, type) => {
    setModalError('');
    try {
      const { download_url } = await apiRequest(
        `/officer/students/${studentId}/file-url?type=${type}`,
        { token: user.idToken }
      );
      window.open(download_url, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setModalError(err?.message || `Unable to open student ${type}.`);
    }
  };

  const handleVerifyDecision = async (decision) => {
    if (decision === 'REJECTED' && !remarks.trim()) {
      setModalError('Remarks are required when rejecting a student profile.');
      return;
    }
    setModalError('');
    setSubmitting(true);
    try {
      await apiRequest(`/officer/students/${selectedStudent.student_id}/verify`, {
        method: 'POST',
        token: user.idToken,
        body: { decision, remarks: remarks.trim() },
      });
      setSelectedStudent(null);
      setNotice(`Student marked as ${decision}.`);
      loadData(activeTab);
    } catch (err) {
      setModalError(err?.message || 'Verification action failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateRollNo = async () => {
    if (!rollInput.trim()) {
      setModalError('Roll number cannot be empty.');
      return;
    }
    setModalError('');
    setSubmitting(true);
    try {
      const updated = await apiRequest(
        `/officer/students/${selectedStudent.student_id}/roll-no`,
        {
          method: 'PUT',
          token: user.idToken,
          body: { roll_no: rollInput.trim().toUpperCase(), reason: rollReason.trim() },
        }
      );
      setSelectedStudent((prev) => ({ ...prev, roll_no: updated.roll_no }));
      setNotice(`Updated roll number to ${updated.roll_no}.`);
      loadData(activeTab);
    } catch (err) {
      setModalError(err?.message || 'Unable to update roll number.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            Student Verification Queue
          </h1>
          <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
            Inspect student marksheets, verify academic eligibility data, and manage custom attributes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowFieldsPanel((v) => !v)}
          className="inline-flex w-fit items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
        >
          Custom Fields ({customFields.length})
          {showFieldsPanel ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
      </div>

      {error && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadData(activeTab)}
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

      {showFieldsPanel && (
        <section className="mb-6 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-white">
            Custom Student Attributes
          </h2>
          <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
            Define institution-specific fields (`number`, `text`, or `boolean`) rendered on student
            profiles.
          </p>

          <form onSubmit={handleCreateCustomField} className="mt-4 grid gap-3 sm:grid-cols-5">
            <input
              type="text"
              required
              placeholder="field_key (e.g. gap_years)"
              value={newField.field_key}
              onChange={(e) => setNewField({ ...newField, field_key: e.target.value })}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-400"
            />
            <input
              type="text"
              required
              placeholder="Display label (e.g. Gap Years)"
              value={newField.label}
              onChange={(e) => setNewField({ ...newField, label: e.target.value })}
              className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-400"
            />
            <SelectMenu
              ariaLabel="Custom field type"
              value={newField.field_type}
              onChange={(val) => setNewField({ ...newField, field_type: val })}
              options={FIELD_TYPE_OPTIONS}
            />
            <label className="flex items-center gap-2 rounded-lg border border-zinc-200 px-3 py-2 text-xs text-zinc-700 dark:border-zinc-800 dark:text-zinc-200">
              <input
                type="checkbox"
                checked={newField.required}
                onChange={(e) => setNewField({ ...newField, required: e.target.checked })}
                className="h-3.5 w-3.5 rounded border-zinc-300 text-zinc-900"
              />
              Required
            </label>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-xs font-medium text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              <Plus className="h-3.5 w-3.5" /> Add Field
            </button>
          </form>

          {customFields.length === 0 ? (
            <p className="mt-4 text-xs text-zinc-500 dark:text-zinc-400">
              No custom fields defined yet.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-zinc-100 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
              {customFields.map((cf) => (
                <div
                  key={cf.field_key}
                  className="flex items-center justify-between px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-medium text-zinc-900 dark:text-white">{cf.label}</span>
                    <span className="ml-2 font-mono text-zinc-500 dark:text-zinc-400">
                      {cf.field_key}
                    </span>
                    <span className="ml-2 rounded bg-zinc-100 px-1.5 py-0.5 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                      {cf.field_type}
                    </span>
                    {cf.required && (
                      <span className="ml-1.5 rounded bg-zinc-900 px-1.5 py-0.5 text-white dark:bg-zinc-100 dark:text-zinc-900">
                        required
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCustomField(cf.field_key)}
                    aria-label={`Delete ${cf.field_key}`}
                    className="rounded-md p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex w-fit items-center gap-0.5 rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
          {TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                activeTab === tab
                  ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                  : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by roll no, name, branch..."
            className="w-full rounded-lg border border-zinc-200 bg-white py-1.5 pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-900 focus:outline-none sm:w-64 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:focus:border-zinc-400"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        {loading ? (
          <div className="space-y-3 p-6">
            <div className="h-8 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />
            <div className="h-8 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />
            <div className="h-8 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-200">
              {students.length === 0
                ? `No students in ${activeTab} queue.`
                : 'No students match your search filter.'}
            </p>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              {students.length === 0
                ? 'Student records appear here once students register and submit their profiles.'
                : 'Clear the search box to view all students in this queue.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-zinc-200 text-left text-xs dark:divide-zinc-800">
              <thead className="bg-zinc-50 font-medium uppercase tracking-wider text-zinc-500 dark:bg-zinc-950/50 dark:text-zinc-400">
                <tr>
                  <th className="px-4 py-3">Roll No</th>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">Passing Year</th>
                  <th className="px-4 py-3">CGPA</th>
                  <th className="px-4 py-3">Backlogs</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
                {filteredStudents.map((stu) => (
                  <tr
                    key={stu.student_id}
                    className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40"
                  >
                    <td className="px-4 py-3 font-mono text-zinc-800 dark:text-zinc-200">
                      {stu.roll_no || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-zinc-900 dark:text-white">
                        {stu.name || '—'}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400">{stu.email}</div>
                    </td>
                    <td className="px-4 py-3 text-zinc-700 dark:text-zinc-300">
                      {stu.branch || '—'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-zinc-700 dark:text-zinc-300">
                      {stu.passing_year ?? '—'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-zinc-700 dark:text-zinc-300">
                      {stu.cgpa ?? '—'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-zinc-700 dark:text-zinc-300">
                      {stu.active_backlogs ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={stu.verification_status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openModal(stu)}
                        className="rounded-lg border border-zinc-300 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
                      >
                        Inspect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {selectedStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-zinc-200 bg-white p-6 shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-start justify-between border-b border-zinc-200 pb-4 dark:border-zinc-800">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-zinc-900 dark:text-white">
                    {selectedStudent.name || selectedStudent.email}
                  </h2>
                  <StatusBadge status={selectedStudent.verification_status} />
                </div>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  {selectedStudent.email}
                  {selectedStudent.roll_no ? ` · Roll No: ${selectedStudent.roll_no}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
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
                  {selectedStudent.branch || '—'}
                </strong>
              </div>
              <div>
                <span className="text-zinc-500 dark:text-zinc-400">Passing Year:</span>{' '}
                <strong className="tabular-nums text-zinc-900 dark:text-white">
                  {selectedStudent.passing_year ?? '—'}
                </strong>
              </div>
              <div>
                <span className="text-zinc-500 dark:text-zinc-400">CGPA:</span>{' '}
                <strong className="tabular-nums text-zinc-900 dark:text-white">
                  {selectedStudent.cgpa ?? '—'}
                </strong>
              </div>
              <div>
                <span className="text-zinc-500 dark:text-zinc-400">Backlogs:</span>{' '}
                <strong className="tabular-nums text-zinc-900 dark:text-white">
                  {selectedStudent.active_backlogs ?? '—'}
                </strong>
              </div>
              <div>
                <span className="text-zinc-500 dark:text-zinc-400">10th %:</span>{' '}
                <strong className="tabular-nums text-zinc-900 dark:text-white">
                  {selectedStudent.tenth_pct ?? '—'}
                </strong>
              </div>
              <div>
                <span className="text-zinc-500 dark:text-zinc-400">12th %:</span>{' '}
                <strong className="tabular-nums text-zinc-900 dark:text-white">
                  {selectedStudent.twelfth_pct ?? '—'}
                </strong>
              </div>
            </div>

            {Object.keys(selectedStudent.custom_attributes || {}).length > 0 && (
              <div className="mt-4 rounded-lg border border-zinc-200 p-3 text-xs dark:border-zinc-800">
                <p className="font-medium text-zinc-700 dark:text-zinc-200">Custom Attributes</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {Object.entries(selectedStudent.custom_attributes).map(([k, v]) => (
                    <div key={k}>
                      <span className="font-mono text-zinc-500 dark:text-zinc-400">{k}:</span>{' '}
                      <strong className="text-zinc-900 dark:text-white">{String(v)}</strong>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!selectedStudent.marksheet_s3_key}
                onClick={() => handlePreviewStudentFile(selectedStudent.student_id, 'marksheet')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Preview Marksheet (5-min link) <ExternalLink className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!selectedStudent.tenth_marksheet_s3_key}
                onClick={() =>
                  handlePreviewStudentFile(selectedStudent.student_id, 'tenth_marksheet')
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Preview 10th Marksheet <ExternalLink className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!selectedStudent.twelfth_marksheet_s3_key}
                onClick={() =>
                  handlePreviewStudentFile(selectedStudent.student_id, 'twelfth_marksheet')
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Preview 12th Marksheet <ExternalLink className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!selectedStudent.resume_s3_key}
                onClick={() => handlePreviewStudentFile(selectedStudent.student_id, 'resume')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Preview Resume <ExternalLink className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <p className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                Officer Roll Number Override
              </p>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={rollInput}
                  onChange={(e) => setRollInput(e.target.value)}
                  placeholder="22CSE104"
                  className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 font-mono text-xs uppercase text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
                <input
                  type="text"
                  value={rollReason}
                  onChange={(e) => setRollReason(e.target.value)}
                  placeholder="Reason for change"
                  className="flex-1 rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
                />
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleUpdateRollNo}
                  className="rounded-lg border border-zinc-300 bg-zinc-50 px-3 py-1.5 text-xs font-medium text-zinc-800 hover:bg-zinc-100 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
                >
                  Update Roll No
                </button>
              </div>
            </div>

            <div className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
              <label
                htmlFor="remarks"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-200"
              >
                Verification Remarks (mandatory for rejection)
              </label>
              <textarea
                id="remarks"
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Optional approval note or clear reason for rejection"
                className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />

              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleVerifyDecision('REJECTED')}
                  className="rounded-lg border border-rose-300 bg-white px-4 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800 dark:bg-zinc-950 dark:text-rose-300 dark:hover:bg-rose-950/50"
                >
                  Reject
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleVerifyDecision('VERIFIED')}
                  className="rounded-lg bg-emerald-700 px-4 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                >
                  Approve &amp; Verify
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
