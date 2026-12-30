import {
  BarChart3,
  Briefcase,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  GraduationCap,
  Layers,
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
import AmbientBackdrop from './AmbientBackdrop';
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
        { to: '/officer/dashboard', label: 'Analytics Dashboard', icon: BarChart3 },
        { to: '/officer/students', label: 'Verification Queue', icon: ShieldCheck },
        { to: '/officer/drives', label: 'Drives & AI Rules', icon: Briefcase },
        { to: '/officer/rounds', label: 'Manage Rounds & CSV', icon: Layers },
      ]
    : isStudent
      ? [
          { to: '/student/drives', label: 'Placement Drives', icon: Briefcase },
          { to: '/student/applications', label: 'My Applications', icon: ClipboardList },
          { to: '/student/profile', label: 'Profile & Documents', icon: UserCheck },
        ]
      : [];

  const activeNav = navItems.find((item) => location.pathname.startsWith(item.to));
  const portalTitle = isOfficer ? 'Officer Portal' : isStudent ? 'Student Portal' : 'Portal';
  const initials = (user?.name || user?.email || 'U')
    .split(/[\s@._-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0].toUpperCase())
    .join('');

  const sidebarContent = (isMobile = false) => {
    const isCompact = !isMobile && collapsed;
    return (
      <div className="flex h-full flex-col justify-between bg-[#fcf9f3]/80 text-zinc-900 backdrop-blur-md dark:bg-[#16161a] dark:text-zinc-100">
        <div>
          <div className="flex h-14 items-center justify-between border-b border-stone-200/90 px-4 dark:border-zinc-800">
            <Link
              to="/"
              onClick={() => setMobileNavOpen(false)}
              className="flex items-center gap-2.5 overflow-hidden"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900">
                <GraduationCap className="h-4 w-4" />
              </span>
              {!isCompact && (
                <div className="min-w-0 leading-tight">
                  <span className="block truncate text-sm font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
                    PlacePilot
                  </span>
                  <span className="block truncate text-[11px] text-zinc-500 dark:text-zinc-400">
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
                className="rounded-md p-1.5 text-zinc-500 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
              >
                <X className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCollapsed((v) => !v)}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className="hidden rounded-md p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 lg:inline-flex dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
              >
                {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
              </button>
            )}
          </div>

          <div className="px-2.5 pt-4">
            {!isCompact && (
              <p className="mb-1.5 px-2.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                Navigation
              </p>
            )}

            <nav className="space-y-0.5" aria-label="Primary navigation">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = location.pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    onClick={() => setMobileNavOpen(false)}
                    title={isCompact ? item.label : undefined}
                    className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-colors ${
                      active
                        ? 'bg-stone-200/75 text-zinc-900 dark:bg-zinc-800 dark:text-white'
                        : 'text-zinc-600 hover:bg-stone-200/45 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800/50 dark:hover:text-zinc-100'
                    }`}
                  >
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        active
                          ? 'text-zinc-900 dark:text-white'
                          : 'text-zinc-400 dark:text-zinc-500'
                      }`}
                    />
                    {!isCompact && <span className="truncate">{item.label}</span>}
                  </Link>
                );
              })}
            </nav>
          </div>
        </div>

        <div className="space-y-2 border-t border-stone-200/90 p-3 dark:border-zinc-800">
          {!isCompact && (
            <div className="flex items-center gap-2.5 px-1 py-1">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-zinc-200 text-[11px] font-semibold text-zinc-800 dark:bg-zinc-800 dark:text-zinc-200">
                {initials}
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  {isOfficer && <StatusBadge status="Officer" />}
                  {isStudent && <StatusBadge status="Student" />}
                </div>
                {user?.email && (
                  <p className="mt-0.5 truncate text-[11px] text-zinc-500 dark:text-zinc-400">
                    {user.email}
                  </p>
                )}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={logout}
            title={isCompact ? 'Sign out' : undefined}
            className={`flex w-full items-center ${
              isCompact ? 'justify-center' : 'gap-2 px-2.5'
            } rounded-lg py-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100`}
          >
            <LogOut className="h-3.5 w-3.5 shrink-0" />
            {!isCompact && <span>Sign out</span>}
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="relative flex min-h-screen bg-[#f5efe6] text-zinc-900 dark:bg-[#111113] dark:text-zinc-100">
      <AmbientBackdrop />
      <aside
        className={`relative z-10 hidden shrink-0 border-r border-stone-200/90 transition-[width] duration-150 lg:sticky lg:top-0 lg:block lg:h-screen dark:border-zinc-800 ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        {sidebarContent(false)}
      </aside>

      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 border-r border-stone-200/90 shadow-xl dark:border-zinc-800">
            {sidebarContent(true)}
          </aside>
        </div>
      )}

      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-stone-200/90 bg-[#fcf9f3]/80 px-4 backdrop-blur-md sm:px-6 lg:px-8 dark:border-zinc-800 dark:bg-[#16161a]/90">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="rounded-md border border-stone-200 p-1.5 text-zinc-600 hover:bg-stone-100 lg:hidden dark:border-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <span>{portalTitle}</span>
              {activeNav && (
                <>
                  <span>/</span>
                  <span className="font-medium text-zinc-900 dark:text-zinc-100">
                    {activeNav.label}
                  </span>
                </>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white/90 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-stone-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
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

        <main className="flex w-full flex-1 flex-col px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
