import { AlertCircle, AlertTriangle, Award, CheckCircle2, Clock } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import AppShell from '../../components/AppShell';
import StatusBadge from '../../components/StatusBadge';

function formatTimestamp(iso) {
  if (!iso) return '—';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

export default function StudentApplicationsPage() {
  const { user } = useAuth();
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmModal, setConfirmModal] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const loadApplications = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await apiRequest('/student/applications', { token: user.idToken });
      setApplications(data.applications || []);
    } catch (err) {
      setError(err?.message || 'Unable to load your applications.');
    } finally {
      setLoading(false);
    }
  }, [user.idToken]);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  const activeAcceptedOffer = useMemo(
    () => applications.find((a) => a.status === 'OFFER_ACCEPTED') || null,
    [applications]
  );

  const handleConfirmAction = async () => {
    if (!confirmModal) return;
    const { type, app } = confirmModal;
    setError('');
    setNotice('');
    setSubmitting(true);
    try {
      if (type === 'accept') {
        const res = await apiRequest(`/student/applications/${app.drive_id}/accept-offer`, {
          method: 'POST',
          token: user.idToken,
          body: {},
        });
        setNotice(
          res.superseded_drive_id
            ? `Accepted offer from ${app.company_name} (${app.ctc_lpa} LPA). Your previous offer was marked SUPERSEDED.`
            : `Offer accepted from ${app.company_name} (${app.ctc_lpa} LPA).`
        );
      } else {
        await apiRequest(`/student/applications/${app.drive_id}/decline-offer`, {
          method: 'POST',
          token: user.idToken,
          body: { confirm: true },
        });
        setNotice(`Offer from ${app.company_name} permanently declined.`);
      }
      setConfirmModal(null);
      await loadApplications();
    } catch (err) {
      setError(err?.message || 'Unable to update offer status.');
      setConfirmModal(null);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          My Applications
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Track round-by-round selection results and respond to active offers.
        </p>
      </div>

      {activeAcceptedOffer && (
        <div className="mb-5 flex flex-col gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-emerald-900/70 dark:bg-emerald-950/50">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <Award className="h-5 w-5" />
            </span>
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Active Accepted Offer
              </p>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {activeAcceptedOffer.company_name} — {activeAcceptedOffer.role} (
                {activeAcceptedOffer.ctc_lpa} LPA)
              </p>
            </div>
          </div>
          <StatusBadge status="OFFER_ACCEPTED" />
        </div>
      )}

      {error && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/60 dark:text-rose-200">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadApplications}
            className="rounded-lg border border-rose-300 bg-white px-2.5 py-1 text-xs font-semibold hover:bg-rose-50 dark:border-rose-800 dark:bg-slate-900"
          >
            Retry
          </button>
        </div>
      )}

      {notice && (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/60 dark:text-emerald-200">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <span>{notice}</span>
        </div>
      )}

      {loading ? (
        <div className="space-y-4">
          <div className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
          <div className="h-32 animate-pulse rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
        </div>
      ) : applications.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
            You have not applied to any placement drives yet.
          </p>
          <Link
            to="/student/drives"
            className="mt-4 inline-block rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Browse Published Drives
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {applications.map((app) => (
            <article
              key={app.drive_id}
              className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs sm:p-6 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h2 className="text-base font-bold text-slate-900 dark:text-white">
                      {app.company_name}
                    </h2>
                    <StatusBadge status={app.status} />
                  </div>
                  <p className="mt-0.5 text-sm text-slate-700 dark:text-slate-300">
                    {app.role} · <span className="font-bold tabular-nums">{app.ctc_lpa} LPA</span>
                  </p>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Current Stage:{' '}
                    <strong className="text-slate-700 dark:text-slate-200">{app.current_round}</strong>{' '}
                    · Applied {formatTimestamp(app.applied_at)}
                  </p>
                </div>

                {app.status === 'SELECTED' && (
                  <div className="flex flex-col items-start gap-1.5 sm:items-end">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!app.can_accept_offer}
                        onClick={() => setConfirmModal({ type: 'accept', app })}
                        className="rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 dark:disabled:bg-slate-800 dark:disabled:text-slate-500"
                      >
                        Accept Offer
                      </button>
                      <button
                        type="button"
                        disabled={!app.can_decline_offer}
                        onClick={() => setConfirmModal({ type: 'decline', app })}
                        className="rounded-xl border border-rose-300 bg-white px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50 dark:border-rose-800 dark:bg-slate-950 dark:text-rose-300 dark:hover:bg-rose-950/60"
                      >
                        Decline Offer
                      </button>
                    </div>
                    {!app.can_accept_offer && app.accept_block_reason && (
                      <p className="text-xs text-rose-700 dark:text-rose-400">
                        {app.accept_block_reason}
                      </p>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-4 border-t border-slate-100 pt-3.5 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Round Timeline
                </p>
                {!app.round_history || app.round_history.length === 0 ? (
                  <p className="mt-2 inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                    <Clock className="h-3.5 w-3.5" /> Awaiting round updates from Placement Officer.
                  </p>
                ) : (
                  <ol className="mt-2.5 space-y-2.5 border-l-2 border-indigo-200 pl-4 dark:border-indigo-900">
                    {app.round_history.map((entry, idx) => (
                      <li key={idx} className="relative text-xs">
                        <span
                          className="absolute top-1.5 -left-[21px] h-2 w-2 rounded-full bg-indigo-600 dark:bg-indigo-400"
                          aria-hidden="true"
                        />
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {entry.round}
                          </span>
                          <StatusBadge status={entry.status_after || entry.result} />
                          <span className="text-slate-400 dark:text-slate-500">
                            {formatTimestamp(entry.updated_at)}
                          </span>
                        </div>
                        {entry.remarks && (
                          <p className="mt-0.5 text-slate-600 dark:text-slate-300">{entry.remarks}</p>
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {confirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-start gap-3">
              <AlertTriangle
                className={`mt-0.5 h-5 w-5 shrink-0 ${
                  confirmModal.type === 'decline' ? 'text-rose-600' : 'text-amber-600'
                }`}
              />
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  {confirmModal.type === 'accept'
                    ? 'Confirm Offer Acceptance'
                    : 'Decline Offer Permanently'}
                </h2>
                {confirmModal.type === 'accept' ? (
                  <div className="mt-2 space-y-2 text-xs text-slate-600 dark:text-slate-300">
                    <p>
                      You are accepting the offer from{' '}
                      <strong className="text-slate-900 dark:text-white">
                        {confirmModal.app.company_name} ({confirmModal.app.ctc_lpa} LPA)
                      </strong>
                      .
                    </p>
                    {activeAcceptedOffer && activeAcceptedOffer.drive_id !== confirmModal.app.drive_id && (
                      <p className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-amber-900 dark:border-amber-800/70 dark:bg-amber-950/60 dark:text-amber-200">
                        Accepting {confirmModal.app.company_name} ({confirmModal.app.ctc_lpa} LPA)
                        will mark your previous offer from {activeAcceptedOffer.company_name} (
                        {activeAcceptedOffer.ctc_lpa} LPA) as <strong>SUPERSEDED</strong>.
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-600 dark:text-slate-300">
                    Declining the offer from{' '}
                    <strong className="text-slate-900 dark:text-white">
                      {confirmModal.app.company_name}
                    </strong>{' '}
                    is final and cannot be undone. Your placement status will not change.
                  </p>
                )}
              </div>
            </div>

            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmModal(null)}
                className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmAction}
                className={`rounded-xl px-4 py-2 text-xs font-semibold text-white disabled:opacity-60 ${
                  confirmModal.type === 'decline'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {submitting
                  ? 'Updating...'
                  : confirmModal.type === 'accept'
                    ? 'Confirm Accept'
                    : 'Confirm Decline'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}
