import {
  ArrowRight,
  BarChart3,
  Briefcase,
  CheckCircle2,
  ClipboardCheck,
  FileSearch,
  GraduationCap,
  Lock,
  Moon,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import heroIllustration from '../assets/student-campus-hero.jpg';
import { useTheme } from '../theme/ThemeContext';

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Student Profile & Verification',
    desc: 'Students submit academic percentages, branch, passing year, roll number, and private PDF marksheets/resumes for Officer review.',
    icon: ShieldCheck,
  },
  {
    step: '02',
    title: 'AI JD PDF Rule Drafting',
    desc: 'Placement Officers upload a company JD PDF to draft structured rules via Gemini, then test student reach in the What-If Simulator.',
    icon: FileSearch,
  },
  {
    step: '03',
    title: 'Exact 4-State Eligibility',
    desc: 'Every student immediately sees ELIGIBLE, NOT_ELIGIBLE, INFORMATION_REQUIRED, or VERIFICATION_PENDING with exact reasons.',
    icon: ClipboardCheck,
  },
  {
    step: '04',
    title: 'Bulk CSV Rounds & Offer Safety',
    desc: 'Officers import round results by roll number; accepted offers enforce Dream-Offer CTC multipliers atomically.',
    icon: BarChart3,
  },
];

export default function LandingPage() {
  const { theme, toggleTheme } = useTheme();

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-[#090d16] dark:text-slate-100">
      {/* Top Glass Header */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-800 text-white shadow-sm shadow-indigo-500/25">
              <GraduationCap className="h-5 w-5" />
            </span>
            <div className="leading-tight">
              <span className="block text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                PlacePilot
              </span>
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Placement Drive Tracker
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-6 text-xs font-semibold text-slate-600 md:flex dark:text-slate-300">
            <a href="#workflow" className="hover:text-indigo-600 dark:hover:text-indigo-400">
              How It Works
            </a>
            <a href="#portals" className="hover:text-indigo-600 dark:hover:text-indigo-400">
              Portals
            </a>
            <a href="#security" className="hover:text-indigo-600 dark:hover:text-indigo-400">
              Guardrails
            </a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-2.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5 text-amber-400" />
              ) : (
                <Moon className="h-3.5 w-3.5 text-indigo-600" />
              )}
              <span className="hidden sm:inline">{theme === 'dark' ? 'Light' : 'Dark'}</span>
            </button>

            <Link
              to="/login"
              className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              Sign in
            </Link>

            <Link
              to="/signup"
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white shadow-sm shadow-indigo-500/25 transition-colors hover:bg-indigo-700"
            >
              Student Sign Up
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200/80 bg-white dark:border-slate-800/80 dark:bg-slate-950">
        <div
          className="pointer-events-none absolute -top-32 right-0 h-96 w-96 rounded-full bg-indigo-500/10 blur-3xl dark:bg-indigo-500/15"
          aria-hidden="true"
        />
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:border-indigo-800/80 dark:bg-indigo-950/70 dark:text-indigo-300">
              <Briefcase className="h-3.5 w-3.5" />
              <span>Campus Recruitment &amp; Eligibility Platform</span>
            </div>

            <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl lg:text-[42px] lg:leading-[1.15] dark:text-white">
              From Company JD PDFs to Transparent Campus Offers.
            </h1>

            <p className="mt-4 text-base leading-relaxed text-slate-600 dark:text-slate-300">
              Every student sees exactly whether they qualify for a placement drive — and why —
              while Placement Officers verify records, draft rules from PDFs, run What-If cohort
              simulations, and publish round results in seconds.
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                to="/signup"
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-3 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition-all hover:bg-indigo-700"
              >
                Get Started as Student
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-5 py-3 text-sm font-semibold text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                Sign In (Student / Officer)
              </Link>
            </div>

            <div className="mt-8 flex flex-wrap gap-2.5">
              {[
                '4-State Rule Engine',
                'Private 5-Min S3 Vault',
                'Dream-Offer CTC Policy',
                'Daily 9 AM IST Reminders',
              ].map((pill) => (
                <span
                  key={pill}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  {pill}
                </span>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="relative rounded-3xl border border-slate-200/90 bg-gradient-to-br from-indigo-50 via-white to-emerald-50/60 p-4 shadow-xl shadow-slate-200/60 dark:border-slate-800 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950/60 dark:shadow-none">
              <div className="overflow-hidden rounded-2xl border border-slate-200/80 bg-white dark:border-slate-800">
                <img
                  src={heroIllustration}
                  alt="Student holding a laptop alongside stacked books, graduation cap, and eligibility check cards"
                  className="h-auto w-full object-cover"
                />
              </div>

              <div className="mt-3 grid grid-cols-2 gap-2.5">
                <div className="rounded-xl border border-slate-200/80 bg-white/95 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/90">
                  <p className="text-[11px] font-semibold text-indigo-700 dark:text-indigo-400">
                    For Students
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    Clear eligibility reasons &amp; round timeline
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200/80 bg-white/95 px-3.5 py-2.5 dark:border-slate-800 dark:bg-slate-950/90">
                  <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    For Officers
                  </p>
                  <p className="mt-0.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                    PDF AI extraction, What-If &amp; CSV rounds
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Workflow Section */}
      <section id="workflow" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">
            End-to-End Flow
          </p>
          <h2 className="mt-2 text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Built for real campus placement operations
          </h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">
            No manual spreadsheet guesswork. Every eligibility check, document edit, and offer
            update follows strict server-side invariants.
          </p>
        </div>

        <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {WORKFLOW_STEPS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.step}
                className="rounded-2xl border border-slate-200/90 bg-white p-5 shadow-2xs transition-all hover:-translate-y-0.5 hover:border-indigo-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700"
              >
                <div className="flex items-center justify-between">
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-700 dark:bg-indigo-950/80 dark:text-indigo-300">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="font-mono text-xs font-bold text-slate-400 dark:text-slate-500">
                    {item.step}
                  </span>
                </div>
                <h3 className="mt-4 text-sm font-bold text-slate-900 dark:text-white">
                  {item.title}
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                  {item.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* Dual Portals Preview */}
      <section
        id="portals"
        className="border-y border-slate-200/80 bg-white py-14 dark:border-slate-800/80 dark:bg-slate-950"
      >
        <div className="mx-auto grid max-w-6xl gap-6 px-4 sm:px-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 dark:border-slate-800 dark:bg-slate-900/70">
            <span className="inline-block rounded-full bg-indigo-100 px-3 py-1 text-[11px] font-bold text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300">
              Student Workspace
            </span>
            <h3 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
              Know exactly where you stand for every company
            </h3>
            <ul className="mt-4 space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  Lock your unique Roll Number atomically and upload Marksheet &amp; Resume PDFs securely.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  View exact qualifying or failing rules (CGPA, backlogs, branch, passing year, Dream-Offer).
                </span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                <span>
                  Track every selection round and accept or permanently decline offers safely.
                </span>
              </li>
            </ul>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-6 dark:border-slate-800 dark:bg-slate-900/70">
            <span className="inline-block rounded-full bg-emerald-100 px-3 py-1 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              Placement Officer Suite
            </span>
            <h3 className="mt-3 text-lg font-bold text-slate-900 dark:text-white">
              Verify faster, simulate cutoffs, and publish cleanly
            </h3>
            <ul className="mt-4 space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
              <li className="flex items-start gap-2">
                <SlidersHorizontal className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                <span>
                  Test CGPA/branch/backlog cutoffs against verified students using the live What-If Simulator.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <SlidersHorizontal className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                <span>
                  Extract draft rules from digital JD PDFs using pypdf + Gemini before manual review.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <SlidersHorizontal className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" />
                <span>
                  Import round results by Roll No CSV with instant unknown/non-applied exception lists.
                </span>
              </li>
            </ul>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer id="security" className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
            <Lock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>
              PlacePilot — Cognito JWT RBAC, Private S3 Presigned Access &amp; Immutable AuditLog.
            </span>
          </div>
          <div className="flex items-center gap-4 text-xs font-semibold">
            <Link to="/login" className="text-indigo-600 hover:underline dark:text-indigo-400">
              Sign in
            </Link>
            <Link to="/signup" className="text-slate-700 hover:underline dark:text-slate-300">
              Student Registration
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
