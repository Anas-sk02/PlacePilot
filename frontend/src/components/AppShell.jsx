import {
  BarChart3,
  Briefcase,
  ClipboardList,
  GraduationCap,
  Layers,
  LogOut,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import StatusBadge from './StatusBadge';

export default function AppShell({ children }) {
  const { user, logout } = useAuth();
  const location = useLocation();

  const isOfficer = user?.groups?.includes('Officer');
  const isStudent = user?.groups?.includes('Student') && !isOfficer;

  const navItems = isOfficer
    ? [
        { to: '/officer/dashboard', label: 'Dashboard', icon: BarChart3 },
        { to: '/officer/students', label: 'Verification Queue', icon: ShieldCheck },
        { to: '/officer/drives', label: 'Drives', icon: Briefcase },
        { to: '/officer/rounds', label: 'Manage Rounds', icon: Layers },
      ]
    : isStudent
      ? [
          { to: '/student/drives', label: 'Drives', icon: Briefcase },
          { to: '/student/applications', label: 'My Applications', icon: ClipboardList },
          { to: '/student/profile', label: 'Profile', icon: UserCheck },
        ]
      : [];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link to="/" className="flex items-center gap-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-700 text-white">
                <GraduationCap className="h-4 w-4" />
              </span>
              <div className="leading-tight">
                <span className="block text-sm font-semibold tracking-tight text-slate-900">
                  Placement Drive Tracker
                </span>
                <span className="block text-[11px] text-slate-500">
                  Campus Recruitment Portal
                </span>
              </div>
            </Link>

            <nav className="hidden items-center gap-1 sm:flex">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = location.pathname.startsWith(item.to);
                return (
                  <Link
                    key={item.to}
                    to={item.to}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                      active
                        ? 'bg-slate-100 text-slate-900'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4 text-slate-500" />
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            {isOfficer && <StatusBadge status="Officer" />}
            {isStudent && <StatusBadge status="Student" />}
            {user?.email && (
              <span className="hidden text-xs text-slate-600 md:inline">
                {user.email}
              </span>
            )}
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign out
            </button>
          </div>
        </div>

        {navItems.length > 0 && (
          <nav className="flex items-center gap-1 overflow-x-auto border-t border-slate-100 px-4 py-1.5 sm:hidden">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = location.pathname.startsWith(item.to);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium ${
                    active ? 'bg-slate-100 text-slate-900' : 'text-slate-600'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
