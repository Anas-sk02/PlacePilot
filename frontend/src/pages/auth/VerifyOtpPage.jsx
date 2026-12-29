import { AlertCircle, CheckCircle2, Mail } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { confirmSignUp, resendConfirmationCode } from '../../auth/cognito';
import AuthLayout from '../../components/AuthLayout';

export default function VerifyOtpPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleConfirm = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await confirmSignUp(email, code);
      navigate('/login', { replace: true });
    } catch (err) {
      setError(err?.message || 'Invalid or expired verification code.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!email.trim()) {
      setError('Enter your email address to resend the code.');
      return;
    }
    setError('');
    setNotice('');
    setResending(true);
    try {
      await resendConfirmationCode(email);
      setNotice('A new 6-digit verification code has been sent to your email.');
    } catch (err) {
      setError(err?.message || 'Could not resend verification code.');
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthLayout badge="OTP Verification">
      <div className="rounded-xl border border-zinc-200 bg-white p-6 shadow-xs sm:p-7 dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mb-5 flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
            <Mail className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-base font-semibold text-zinc-900 dark:text-white">
              Verify your email
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Enter the 6-digit code sent by Cognito
            </p>
          </div>
        </div>

        {error && (
          <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400" />
            <p>{error}</p>
          </div>
        )}

        {notice && (
          <div className="mb-4 flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <p>{notice}</p>
          </div>
        )}

        <form onSubmit={handleConfirm} className="space-y-4">
          <div>
            <label
              htmlFor="email"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Email
            </label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-400"
            />
          </div>

          <div>
            <label
              htmlFor="otp"
              className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              6-digit verification code
            </label>
            <input
              id="otp"
              type="text"
              required
              inputMode="numeric"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="123456"
              className="mt-1.5 block w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 font-mono text-sm tracking-widest text-zinc-900 focus:border-zinc-900 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:focus:border-zinc-400"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
          >
            {loading ? 'Verifying...' : 'Confirm email'}
          </button>
        </form>

        <div className="mt-5 flex items-center justify-between text-xs text-zinc-600 dark:text-zinc-400">
          <button
            type="button"
            onClick={handleResend}
            disabled={resending}
            className="font-medium text-zinc-900 hover:underline disabled:opacity-60 dark:text-zinc-100"
          >
            {resending ? 'Sending...' : 'Resend code'}
          </button>
          <Link to="/login" className="font-medium hover:text-zinc-900 dark:hover:text-white">
            Back to sign in
          </Link>
        </div>
      </div>
    </AuthLayout>
  );
}
