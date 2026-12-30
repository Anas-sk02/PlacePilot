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
import AmbientBackdrop from '../components/AmbientBackdrop';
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
    <div className="relative min-h-screen bg-[#f5efe6] text-zinc-900 dark:bg-[#111113] dark:text-zinc-100">
      <AmbientBackdrop />
      <header className="sticky top-0 z-40 border-b border-stone-200/90 bg-[#fcf9f3]/80 backdrop-blur-md dark:border-zinc-800 dark:bg-[#16161a]/90">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
              <GraduationCap className="h-4 w-4" />
            </span>
            <div className="leading-tight">
              <span className="block text-sm font-semibold tracking-tight text-zinc-900 dark:text-white">
                PlacePilot
              </span>
              <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">
                Placement Drive Tracker
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-6 text-xs font-medium text-zinc-600 md:flex dark:text-zinc-400">
            <a href="#workflow" className="hover:text-zinc-900 dark:hover:text-white">
              How It Works
            </a>
            <a href="#portals" className="hover:text-zinc-900 dark:hover:text-white">
              Portals
            </a>
            <a href="#security" className="hover:text-zinc-900 dark:hover:text-white">
              Security
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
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
              className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              Sign in
            </Link>

            <Link
              to="/signup"
              className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
            >
              Student Sign Up
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      <section className="relative z-10 border-b border-stone-200/90 bg-[#fcf9f3]/55 backdrop-blur-sm dark:border-zinc-800 dark:bg-[#16161a]">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-4 py-14 sm:px-6 sm:py-20 lg:grid-cols-12 lg:gap-12 lg:px-8">
          <div className="lg:col-span-6">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Campus Recruitment &amp; Eligibility System
            </p>

            <h1 className="mt-3 text-3xl font-bold tracking-tight text-zinc-900 sm:text-4xl lg:leading-[1.15] dark:text-white">
              From Company JD PDFs to Transparent Campus Offers.
            </h1>

            <p className="mt-4 text-base leading-relaxed text-zinc-600 dark:text-zinc-300">
              Every student sees whether they qualify for a placement drive — and why — while
              Placement Officers verify records, draft rules from PDFs, simulate cohort cutoffs,
              and publish round results cleanly.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                to="/signup"
                className="inline-flex items-center gap-2 rounded-lg bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white"
              >
                Get Started as Student
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-lg border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-800 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800"
              >
                Sign In (Student / Officer)
              </Link>
            </div>

            <div className="mt-8 grid grid-cols-2 gap-x-6 gap-y-2 border-t border-zinc-200 pt-6 text-xs text-zinc-600 dark:border-zinc-800 dark:text-zinc-400">
              {[
                '4-State Rule Engine',
                'Private 5-Min S3 Vault',
                'Dream-Offer CTC Policy',
                'Daily 9 AM IST Reminders',
              ].map((item) => (
                <div key={item} className="flex items-center gap-2">
                  <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <span>{item}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900">
              <img
                src={heroIllustration}
                alt="Student holding a laptop alongside stacked books, graduation cap, and eligibility check cards"
                className="h-auto w-full rounded-lg object-cover"
              />
            </div>
          </div>
        </div>
      </section>

      <section id="workflow" className="relative z-10 mx-auto max-w-7xl px-4 py-14 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <h2 className="text-xl font-semibold tracking-tight text-zinc-900 dark:text-white">
            How placement operations work
          </h2>
          <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
            Every eligibility check, document edit, and offer decision runs with server-side
            verification.
          </p>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <span className="font-mono text-xs font-medium text-zinc-400 dark:text-zinc-500">
                {item.step}
              </span>
              <h3 className="mt-2 text-sm font-semibold text-zinc-900 dark:text-white">
                {item.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
                {item.desc}
              </p>
            </div>
          ))}
        </div>
      </section>

      <section
        id="portals"
        className="relative z-10 border-y border-stone-200/90 bg-[#fcf9f3]/55 py-14 backdrop-blur-sm dark:border-zinc-800 dark:bg-[#16161a]"
      >
        <div className="mx-auto grid max-w-7xl gap-6 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div className="rounded-xl border border-stone-200/90 bg-white/95 p-6 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Student Portal</p>
            <h3 className="mt-1.5 text-base font-semibold text-zinc-900 dark:text-white">
              Clear eligibility reasons for every company
            </h3>
            <ul className="mt-4 space-y-2 text-xs text-zinc-600 dark:text-zinc-300">
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  Lock unique Roll Number atomically and upload Marksheet &amp; Resume PDFs privately.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  Inspect exact qualifying or failing criteria (CGPA, backlogs, branch, passing year).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>Track selection rounds and respond to offers with Dream-Offer validation.</span>
              </li>
            </ul>
          </div>

          <div className="rounded-xl border border-stone-200/90 bg-white/95 p-6 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
            <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Officer Portal</p>
            <h3 className="mt-1.5 text-base font-semibold text-zinc-900 dark:text-white">
              Verify profiles, simulate rules, and publish drives
            </h3>
            <ul className="mt-4 space-y-2 text-xs text-zinc-600 dark:text-zinc-300">
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-900 dark:text-zinc-100" />
                <span>
                  Simulate CGPA, branch, and backlog rules across verified students without saving.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-900 dark:text-zinc-100" />
                <span>
                  Extract draft rules from digital JD PDFs via pypdf + Gemini before manual review.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-zinc-900 dark:text-zinc-100" />
                <span>
                  Upload round CSVs matched by Roll No with unknown/not-applied reporting.
                </span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      <footer id="security" className="relative z-10 mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
            <Lock className="h-3.5 w-3.5" />
            <span>
              PlacePilot — Cognito JWT RBAC, Private S3 Presigned Access &amp; AuditLog Trail.
            </span>
          </div>
          <div className="flex items-center gap-4 text-xs font-medium">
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
