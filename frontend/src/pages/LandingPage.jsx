import {
  ArrowRight,
  Check,
  GraduationCap,
  Lock,
  Moon,
  Sun,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import heroIllustration from '../assets/student-campus-hero.jpg';
import { useTheme } from '../theme/ThemeContext';

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Student Profile & Verification',
    desc: 'Students submit academic marks, branch, passing year, roll number, and private PDF marksheets/resumes for Officer review.',
  },
  {
    step: '02',
    title: 'AI JD PDF Rule Drafting',
    desc: 'Placement Officers upload a company JD PDF to draft structured rules via Gemini and test cutoffs in the What-If Simulator.',
  },
  {
    step: '03',
    title: 'Exact 4-State Eligibility',
    desc: 'Every student sees ELIGIBLE, NOT_ELIGIBLE, INFORMATION_REQUIRED, or VERIFICATION_PENDING with exact qualifying reasons.',
  },
  {
    step: '04',
    title: 'Bulk CSV Rounds & Offer Safety',
    desc: 'Officers import round results by roll number; accepted offers enforce Dream-Offer CTC multipliers atomically.',
  },
];

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="flex min-h-screen w-full flex-col bg-zinc-100 text-zinc-900 dark:bg-[#111113] dark:text-zinc-100">
      <header className="sticky top-0 z-40 w-full border-b border-zinc-200 bg-white/95 backdrop-blur-xs dark:border-zinc-800 dark:bg-[#16161a]/95">
        <div className="flex h-16 w-full items-center justify-between px-5 sm:px-8 lg:px-12 xl:px-16">
          <Link to="/" className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
              <GraduationCap className="h-4.5 w-4.5" />
            </span>
            <div className="leading-tight">
              <span className="block text-base font-semibold tracking-tight text-zinc-900 dark:text-white">
                PlacePilot
              </span>
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                Placement Drive Tracker
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-8 text-sm font-medium text-zinc-600 md:flex dark:text-zinc-400">
            {[
              { id: 'workflow', label: 'How It Works' },
              { id: 'portals', label: 'Portals' },
              { id: 'security', label: 'Security' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() =>
                  document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth' })
                }
                className="cursor-pointer transition-colors hover:text-zinc-900 dark:hover:text-white"
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-zinc-600" />
              )}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>

            <Link
              to="/login"
              className="rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              Sign in
            </Link>

            <Link
              to="/signup"
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              Student Sign Up
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <section className="flex min-h-[calc(100vh-4rem)] w-full items-center border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-[#16161a]">
        <div className="grid w-full items-center gap-10 px-5 py-12 sm:px-8 sm:py-16 lg:grid-cols-12 lg:gap-14 lg:px-12 xl:px-16">
          <div className="lg:col-span-6">
            <p className="text-sm font-medium text-zinc-500 dark:text-zinc-400">
              Campus Recruitment &amp; Eligibility System
            </p>

            <h1 className="mt-3 text-3xl font-bold tracking-tight text-zinc-900 sm:text-5xl xl:text-[3.25rem] xl:leading-[1.12] dark:text-white">
              From Company JD PDFs to Transparent Campus Offers.
            </h1>

            <p className="mt-5 max-w-2xl text-base leading-relaxed text-zinc-600 sm:text-lg dark:text-zinc-300">
              Every student sees whether they qualify for a placement drive — and why — while
              Placement Officers verify records, draft rules from PDFs, simulate cohort cutoffs,
              and publish round results cleanly.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3.5">
              <Link
                to="/signup"
                className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
              >
                Get Started as Student
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 bg-white px-5 py-3 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                Sign In (Student / Officer)
              </Link>
            </div>

            <div className="mt-10 grid grid-cols-2 gap-x-8 gap-y-3 border-t border-zinc-200 pt-7 text-sm text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
              {[
                '4-State Rule Engine',
                'Private 5-Min S3 Vault',
                'Dream-Offer CTC Policy',
                'Daily 9 AM IST Reminders',
              ].map((item) => (
                <div key={item} className="flex items-center gap-2.5">
                  <Check className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
              <img
                src={heroIllustration}
                alt="Student holding a laptop alongside stacked books, graduation cap, and eligibility check cards"
                className="h-auto w-full rounded-xl object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      <section id="workflow" className="w-full px-5 py-16 sm:px-8 sm:py-20 lg:px-12 xl:px-16">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl dark:text-white">
            How placement operations work
          </h2>
          <p className="mt-2 text-sm text-zinc-600 sm:text-base dark:text-zinc-400">
            Every eligibility check, document edit, and offer decision runs with server-side
            verification.
          </p>
        </div>

        <div className="mt-9 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-zinc-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(0,0,0,0.04)] sm:p-7 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <span className="font-mono text-xs font-semibold text-zinc-400 dark:text-zinc-500">
                {item.step}
              </span>
              <h3 className="mt-2.5 text-base font-semibold text-zinc-900 dark:text-white">
                {item.title}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section
        id="portals"
        className="w-full border-y border-zinc-200 bg-white py-16 sm:py-20 dark:border-zinc-800 dark:bg-[#16161a]"
      >
        <div className="grid w-full gap-7 px-5 sm:px-8 lg:grid-cols-2 lg:px-12 xl:px-16">
          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-7 sm:p-8 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Student Portal
            </p>
            <h3 className="mt-2 text-lg font-semibold text-zinc-900 dark:text-white">
              Clear eligibility reasons for every company
            </h3>
            <ul className="mt-5 space-y-3 text-sm text-zinc-600 dark:text-zinc-300">
              <li className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  Lock unique Roll Number atomically and upload Marksheet &amp; Resume PDFs privately.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  Inspect exact qualifying or failing criteria (CGPA, backlogs, branch, passing year).
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>Track selection rounds and respond to offers with Dream-Offer validation.</span>
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-7 sm:p-8 dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
              Officer Portal
            </p>
            <h3 className="mt-2 text-lg font-semibold text-zinc-900 dark:text-white">
              Verify profiles, simulate rules, and publish drives
            </h3>
            <ul className="mt-5 space-y-3 text-sm text-zinc-600 dark:text-zinc-300">
              <li className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-zinc-900 dark:text-zinc-100" />
                <span>
                  Simulate CGPA, branch, and backlog rules across verified students without saving.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-zinc-900 dark:text-zinc-100" />
                <span>
                  Extract draft rules from digital JD PDFs via pypdf + Gemini before manual review.
                </span>
              </li>
              <li className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-zinc-900 dark:text-zinc-100" />
                <span>
                  Upload round CSVs matched by Roll No with unknown/not-applied reporting.
                </span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <footer id="security" className="mt-auto w-full px-5 py-8 sm:px-8 lg:px-12 xl:px-16">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2 text-sm text-zinc-500 dark:text-zinc-400">
            <Lock className="h-4 w-4 shrink-0" />
            <span>
              PlacePilot — Cognito JWT RBAC, Private S3 Presigned Access &amp; AuditLog Trail.
            </span>
          </div>
          <div className="flex items-center gap-5 text-sm font-medium">
            <Link to="/login" className="text-zinc-900 hover:underline dark:text-zinc-100">
              Sign in
            </Link>
            <Link to="/signup" className="text-zinc-600 hover:underline dark:text-zinc-400">
              Student Registration
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
