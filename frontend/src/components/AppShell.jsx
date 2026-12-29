import {
  BarChart3,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  GraduationCap,
  Layers,
  Lock,
  LogOut,
  Menu,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { useTheme } from '../theme/ThemeContext';
import StatusBadge from './StatusBadge';

export default function AppShell({ children }) {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const location = useLocation();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);

  const isOfficer = user?.groups?.includes('Officer');
  const isStudent = user?.groups?.includes('Student') && !isOfficer;

  const navItems = isOfficer
    ? [
        {
          to: '/officer/dashboard',
          label: 'Analytics Dashboard',
          shortDesc: 'Funnel & conversion insights',
          icon: BarChart3,
        },
        {
          to: '/officer/students',
          label: 'Verification Queue',
          shortDesc: 'Marksheets & custom fields',
          icon: ShieldCheck,
        },
        {
          to: '/officer/drives',
          label: 'Drives & AI Rules',
          shortDesc: 'JD extractor & What-If',
          icon: Briefcase,
        },
        {
          to: '/officer/rounds',
          label: 'Manage Rounds & CSV',
          shortDesc: 'Bulk shortlisting & offers',
          icon: Layers,
        },
      ]
    : isStudent
      ? [
          {
            to: '/student/drives',
            label: 'Placement Drives',
            shortDesc: 'Live eligibility & apply',
            icon: Briefcase,
          },
          {
            to: '/student/applications',
            label: 'My Applications',
            shortDesc: 'Round history & offers',
            icon: ClipboardList,
          },
          {
            to: '/student/profile',
            label: 'Profile & Documents',
            shortDesc: 'Academics & S3 vault',
            icon: UserCheck,
          },
        ]
      : [];

  const activeNav = navItems.find((item) => location.pathname.startsWith(item.to));
  const portalTitle = isOfficer ? 'Placement Officer' : isStudent ? 'Student Workspace' : 'Portal';
  const initials = (user?.name || user?.email || 'U')
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  const sidebarContent = (isMobile = false) => {
    const isCompact = !isMobile && collapsed;
    return (
      <div className="flex h-full flex-col justify-between bg-white text-slate-900 dark:bg-slate-950 dark:text-slate-100">
        <div>
          <div className="flex h-16 items-center justify-between border-b border-slate-200/80 px-4 dark:border-slate-800/80">
            <Link
              to="/"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center gap-3 overflow-hidden"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-indigo-800 text-white shadow-sm shadow-indigo-500/25">
                <GraduationCap className="h-5 w-5" />
              </span>
              {!isCompact && (
                <div className="min-w-0 leading-tight">
                  <span className="block truncate text-sm font-bold tracking-tight text-slate-900 dark:text-white">
                    PlacePilot
                  </span>
                  <span className="block truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                    {portalTitle}
                  </span>
                </div>
              )}
            </Link>

            {isMobile ? (
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCollapsed((v) => !v)}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="hidden rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 lg:inline-flex dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
              </button>
            )}
          </div>

          <div className="px-3 pt-4">
            {!isCompact && (
              <p className="mb-2 px-2.5 text-[10px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
                {isOfficer ? 'Officer Navigation' : 'Student Navigation'}
              </p>
            )}

            <nav className="space-y-1" aria-label="Primary navigation">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = location.pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileNavOpen(false)}
                    title={isCompact ? item.label : undefined}
                    className={`group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all ${
                      active
                        ? 'bg-indigo-50 text-indigo-700 shadow-2xs dark:bg-indigo-950/70 dark:text-indigo-300'
                        : 'text-slate-600 hover:bg-slate-100/80 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {active && (
                      <span
                        className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-indigo-600 dark:bg-indigo-400"
                        aria-hidden="true"
                      />
                    )}
                    <span
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${
                        active
                          ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                          : 'bg-slate-100 text-slate-500 group-hover:bg-white group-hover:text-slate-800 dark:bg-slate-900 dark:text-slate-400 dark:group-hover:bg-slate-800 dark:group-hover:text-slate-200'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    {!isCompact && (
                      <div className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-semibold leading-snug">
                          {item.label}
                        </span>
                        <span className="block truncate text-[11px] font-normal text-slate-500 dark:text-slate-400">
                          {item.shortDesc}
                        </span>
                      </div>
                    )}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>

        <div className="space-y-3 border-t border-slate-200/80 p-3 dark:border-slate-800/80">
          {!isCompact && (
            <div className="rounded-xl border border-slate-200/80 bg-slate-50/90 p-3 dark:border-slate-800 dark:bg-slate-900/70">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200">
                <Lock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <span>Private S3 &amp; Rule Engine</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
                {isOfficer
                  ? 'Every decision, CSV update & drive change writes to AuditLog.'
                  : 'All documents open via 5-minute presigned links.'}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className={`flex w-full items-center ${
              isCompact ? 'justify-center' : 'justify-between'
            } rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800`}
          >
            <span className="flex items-center gap-2">
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-indigo-600" />
              )}
              {!isCompact && <span>{theme === 'dark' ? 'Dark Mode' : 'Light Mode'}</span>}
            </span>
            {!isCompact && (
              <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                {theme === 'dark' ? 'ON' : 'OFF'}
              </span>
            )}
          </button>

          <div
            className={`flex items-center ${
              isCompact ? 'justify-center' : 'gap-2.5'
            } rounded-xl border border-slate-200/80 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-900/60`}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700 dark:bg-indigo-900/80 dark:text-indigo-200">
              {initials}
            </span>
            {!isCompact && (
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  {isOfficer && <StatusBadge status="Officer" />}
                  {isStudent && <StatusBadge status="Student" />}
                </div>
                {user?.email && (
                  <p className="mt-1 truncate text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    {user.email}
                  </p>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={logout}
            title={isCompact ? 'Sign out' : undefined}
            className={`flex w-full items-center ${
              isCompact ? 'justify-center' : 'justify-center gap-2'
            } rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 dark:hover:border-rose-900/80 dark:hover:bg-rose-950/50 dark:hover:text-rose-300`}
          >
            <LogOut className="h-3.5 w-3.5" />
            {!isCompact && <span>Sign out</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-[#090d16] dark:text-slate-100">
      {/* Desktop Persistent Left Sidebar */}
      <aside
        className={`hidden shrink-0 border-r border-slate-200/80 transition-[width] duration-200 lg:sticky lg:top-0 lg:block lg:h-screen dark:border-slate-800/80 ${
          collapsed ? 'w-[76px]' : 'w-68'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {/* Mobile Slide-Over Sidebar */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 h-full w-72 border-r border-slate-200 shadow-2xl dark:border-slate-800">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      {/* Main Content Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md sm:px-6 lg:px-8 dark:border-slate-800/80 dark:bg-slate-950/80">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-900"
            >
              <Menu className="h-5 w-5" />
            </button>

            <div className="flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-slate-900 dark:text-white">
                {portalTitle}
              </span>
              {activeNav && (
                <>
                  <span>/</span>
                  <span className="text-indigo-700 dark:text-indigo-400">{activeNav.label}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-indigo-600" />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>
            <div className="hidden sm:flex">
              {isOfficer && <StatusBadge status="Officer" />}
              {isStudent && <StatusBadge status="Student" />}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
