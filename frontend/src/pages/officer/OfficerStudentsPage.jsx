import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import AppShell from '../../components/AppShell';
import StatusBadge from '../../components/StatusBadge';

const TABS = ['PENDING', 'VERIFIED', 'REJECTED', 'ALL'];

export default function OfficerStudentsPage() {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState('PENDING');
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
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Student Verification Queue
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Inspect student marksheets, verify academic eligibility data, and manage custom attributes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowFieldsPanel((v) => !v)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Custom Fields ({customFields.length})
          {showFieldsPanel ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>
      </div>

      {error && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={() => loadData(activeTab)}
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

      {showFieldsPanel && (
        <section className="mb-6 rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <h2 className="text-sm font-semibold text-slate-900">Custom Student Attributes</h2>
          <p className="mt-1 text-xs text-slate-500">
            Define institution-specific fields (`number`, `text`, or `boolean`) rendered on student profiles.
          </p>

          <form onSubmit={handleCreateCustomField} className="mt-4 grid gap-3 sm:grid-cols-5">
            <input
              type="text"
              required
              placeholder="field_key (e.g. gap_years)"
              value={newField.field_key}
              onChange={(e) => setNewField({ ...newField, field_key: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs focus:border-indigo-600 focus:outline-none"
            />
            <input
              type="text"
              required
              placeholder="Display label (e.g. Gap Years)"
              value={newField.label}
              onChange={(e) => setNewField({ ...newField, label: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-600 focus:outline-none"
            />
            <select
              value={newField.field_type}
              onChange={(e) => setNewField({ ...newField, field_type: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-600 focus:outline-none"
            >
              <option value="number">number</option>
              <option value="text">text</option>
              <option value="boolean">boolean</option>
            </select>
            <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={newField.required}
                onChange={(e) => setNewField({ ...newField, required: e.target.checked })}
                className="h-3.5 w-3.5 rounded border-slate-300 text-indigo-700"
              />
              Required
            </label>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-indigo-700 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-800"
            >
              <Plus className="h-3.5 w-3.5" /> Add Field
            </button>
          </form>

          {customFields.length === 0 ? (
            <p className="mt-4 text-xs text-slate-500">No custom fields defined yet.</p>
          ) : (
            <div className="mt-4 divide-y divide-slate-100 rounded-lg border border-slate-200">
              {customFields.map((cf) => (
                <div key={cf.field_key} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                  <div>
                    <span className="font-medium text-slate-900">{cf.label}</span>
                    <span className="ml-2 font-mono text-slate-500">{cf.field_key}</span>
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-slate-600">
                      {cf.field_type}
                    </span>
                    {cf.required && (
                      <span className="ml-1.5 rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700">
                        required
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDeleteCustomField(cf.field_key)}
                    aria-label={`Delete ${cf.field_key}`}
                    className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <div className="mb-4 flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 w-fit">
        {TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
              activeTab === tab
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs">
        {loading ? (
          <div className="space-y-3 p-6">
            <div className="h-8 animate-pulse rounded bg-slate-100" />
            <div className="h-8 animate-pulse rounded bg-slate-100" />
            <div className="h-8 animate-pulse rounded bg-slate-100" />
          </div>
        ) : students.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-slate-700">
              No students in {activeTab} queue.
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Student records appear here once students register and submit their profiles.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
              <thead className="bg-slate-50 text-xs font-medium uppercase tracking-wider text-slate-500">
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
              <tbody className="divide-y divide-slate-100">
                {students.map((stu) => (
                  <tr key={stu.student_id} className="hover:bg-slate-50/70">
                    <td className="px-4 py-3 font-mono text-xs text-slate-800">
                      {stu.roll_no || '—'}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{stu.name || '—'}</div>
                      <div className="text-xs text-slate-500">{stu.email}</div>
                    </td>
                    <td className="px-4 py-3 text-slate-700">{stu.branch || '—'}</td>
                    <td className="px-4 py-3 tabular-nums text-slate-700">
                      {stu.passing_year ?? '—'}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-slate-700">{stu.cgpa ?? '—'}</td>
                    <td className="px-4 py-3 tabular-nums text-slate-700">
                      {stu.active_backlogs ?? '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={stu.verification_status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openModal(stu)}
                        className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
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
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-semibold text-slate-900">
                    {selectedStudent.name || selectedStudent.email}
                  </h2>
                  <StatusBadge status={selectedStudent.verification_status} />
                </div>
                <p className="mt-0.5 text-xs text-slate-500">
                  {selectedStudent.email}
                  {selectedStudent.roll_no ? ` · Roll No: ${selectedStudent.roll_no}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedStudent(null)}
                className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modalError && (
              <div className="mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{modalError}</span>
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs">
              <div>
                <span className="text-slate-500">Branch:</span>{' '}
                <strong className="text-slate-900">{selectedStudent.branch || '—'}</strong>
              </div>
              <div>
                <span className="text-slate-500">Passing Year:</span>{' '}
                <strong className="tabular-nums text-slate-900">
                  {selectedStudent.passing_year ?? '—'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">CGPA:</span>{' '}
                <strong className="tabular-nums text-slate-900">{selectedStudent.cgpa ?? '—'}</strong>
              </div>
              <div>
                <span className="text-slate-500">Backlogs:</span>{' '}
                <strong className="tabular-nums text-slate-900">
                  {selectedStudent.active_backlogs ?? '—'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">10th %:</span>{' '}
                <strong className="tabular-nums text-slate-900">
                  {selectedStudent.tenth_pct ?? '—'}
                </strong>
              </div>
              <div>
                <span className="text-slate-500">12th %:</span>{' '}
                <strong className="tabular-nums text-slate-900">
                  {selectedStudent.twelfth_pct ?? '—'}
                </strong>
              </div>
            </div>

            {Object.keys(selectedStudent.custom_attributes || {}).length > 0 && (
              <div className="mt-4 rounded-lg border border-slate-200 p-3 text-xs">
                <p className="font-medium text-slate-700">Custom Attributes</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {Object.entries(selectedStudent.custom_attributes).map(([k, v]) => (
                    <div key={k}>
                      <span className="font-mono text-slate-500">{k}:</span>{' '}
                      <strong className="text-slate-900">{String(v)}</strong>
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Preview Marksheet (5-min link) <ExternalLink className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!selectedStudent.resume_s3_key}
                onClick={() => handlePreviewStudentFile(selectedStudent.student_id, 'resume')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Preview Resume <ExternalLink className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="mt-5 border-t border-slate-200 pt-4">
              <p className="text-xs font-semibold text-slate-700">Officer Roll Number Override</p>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                <input
                  type="text"
                  value={rollInput}
                  onChange={(e) => setRollInput(e.target.value)}
                  placeholder="22CSE104"
                  className="rounded-lg border border-slate-300 px-3 py-1.5 font-mono text-xs uppercase focus:border-indigo-600 focus:outline-none"
                />
                <input
                  type="text"
                  value={rollReason}
                  onChange={(e) => setRollReason(e.target.value)}
                  placeholder="Reason for change"
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs focus:border-indigo-600 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleUpdateRollNo}
                  className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50"
                >
                  Update Roll No
                </button>
              </div>
            </div>

            <div className="mt-5 border-t border-slate-200 pt-4">
              <label htmlFor="remarks" className="block text-xs font-semibold text-slate-700">
                Verification Remarks (mandatory for rejection)
              </label>
              <textarea
                id="remarks"
                rows={2}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Optional approval note or clear reason for rejection"
                className="mt-1.5 block w-full rounded-lg border border-slate-300 px-3 py-2 text-xs focus:border-indigo-600 focus:outline-none"
              />

              <div className="mt-4 flex justify-end gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleVerifyDecision('REJECTED')}
                  className="rounded-lg border border-rose-300 bg-white px-4 py-2 text-xs font-medium text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                >
                  Reject
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleVerifyDecision('VERIFIED')}
                  className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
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
