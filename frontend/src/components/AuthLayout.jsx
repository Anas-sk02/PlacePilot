import { ArrowLeft, CheckCircle2, GraduationCap, Moon, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';
import heroIllustration from '../assets/student-campus-hero.jpg';
import { useTheme } from '../theme/ThemeContext';

const HIGHLIGHTS = [
  'Deterministic 4-state eligibility reasons for every drive',
  'Officer-verified academics with private 5-min S3 links',
  'AI JD rule extraction & Dream-Offer transaction safety',
];

export default function AuthLayout({ children, badge = 'Campus Placement Portal' }) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-[#090d16] dark:text-slate-100">
      {/* Left Illustrated Showcase Panel */}
      <div className="relative hidden flex-col justify-between overflow-hidden border-r border-slate-200/80 bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-950 p-10 text-white lg:flex lg:w-[48%] dark:border-slate-800">
        <div
          className="pointer-events-none absolute -top-24 -left-24 h-80 w-80 rounded-full bg-indigo-500/20 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -right-24 -bottom-24 h-80 w-80 rounded-full bg-emerald-500/15 blur-3xl"
          aria-hidden="true"
        />

        <div className="relative z-10 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 text-white shadow-lg shadow-indigo-500/30">
              <GraduationCap className="h-5 w-5" />
            </span>
            <div>
              <span className="block text-base font-bold tracking-tight text-white">PlacePilot</span>
              <span className="block text-xs text-indigo-200/80">Placement Drive Tracker</span>
            </div>
          </Link>
          <span className="rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-medium text-indigo-100">
            {badge}
          </span>
        </div>

        <div className="relative z-10 my-auto py-8">
          <div className="overflow-hidden rounded-2xl border border-white/15 bg-white/95 p-3 shadow-2xl">
            <img
              src={heroIllustration}
              alt="College student with laptop, textbooks, and placement verification status cards"
              className="h-64 w-full rounded-xl object-cover object-center"
            />
          </div>

          <h2 className="mt-7 text-2xl font-bold tracking-tight text-white">
            Transparent eligibility, from job PDF to offer letter.
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm text-indigo-100/90">
            {HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative z-10 text-xs text-indigo-200/60">
          Secured with Amazon Cognito RBAC · Private S3 Vault · AuditLog Trail
        </p>
      </div>

      {/* Right Form Container */}
      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-between px-4 py-4 sm:px-8">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Home
          </Link>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-400" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-indigo-600" />
                <span>Dark</span>
              </>
            )}
          </button>
        </header>

        <div className="flex flex-1 items-center justify-center px-4 pb-12 pt-4 sm:px-8">
          <div className="w-full max-w-md">{children}</div>
        </div>
      </div>
    </div>
  );
}
