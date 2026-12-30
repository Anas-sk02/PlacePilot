import { ArrowLeft, Check, GraduationCap, Moon, Sun } from 'lucide-react';
import { Link } from 'react-router-dom';
import heroIllustration from '../assets/student-campus-hero.jpg';
import { useTheme } from '../theme/ThemeContext';
import AmbientBackdrop from './AmbientBackdrop';

const HIGHLIGHTS = [
  'Deterministic 4-state eligibility reasons for every drive',
  'Officer-verified academics with private 5-min S3 links',
  'AI JD rule extraction & Dream-Offer transaction safety',
];

export default function AuthLayout({ children, badge = 'Campus Placement Portal' }) {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="relative flex min-h-screen bg-[#f5efe6] text-zinc-900 dark:bg-[#111113] dark:text-zinc-100">
      <AmbientBackdrop />
      {/* Left Clean Editorial Panel */}
      <div className="relative z-10 hidden flex-col justify-between border-r border-stone-200/90 bg-[#fcf9f3]/75 p-10 backdrop-blur-md lg:flex lg:w-[46%] dark:border-zinc-800 dark:bg-[#16161a]">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
              <GraduationCap className="h-4 w-4" />
            </span>
            <div>
              <span className="block text-sm font-semibold tracking-tight text-zinc-900 dark:text-white">
                PlacePilot
              </span>
              <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                Placement Drive Tracker
              </span>
            </div>
          </Link>
          <span className="rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300">
            {badge}
          </span>
        </div>

        <div className="my-auto py-8">
          <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white p-2 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
            <img
              src={heroIllustration}
              alt="College student with laptop, textbooks, and placement verification status cards"
              className="h-64 w-full rounded-lg object-cover object-center"
            />
          </div>

          <h2 className="mt-7 text-xl font-semibold tracking-tight text-zinc-900 dark:text-white">
            Transparent eligibility, from job PDF to offer letter.
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm text-zinc-600 dark:text-zinc-400">
            {HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-center gap-2.5">
                <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-zinc-500 dark:text-zinc-500">
          Secured with Amazon Cognito RBAC · Private S3 Vault · AuditLog Trail
        </p>
      </div>

      {/* Right Form Container */}
      <div className="relative z-10 flex flex-1 flex-col">
        <header className="flex items-center justify-between px-4 py-4 sm:px-8">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Home
          </Link>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5 text-amber-400" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 text-zinc-600" />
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
