import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import LandingPage from './pages/LandingPage';
import ForgotPasswordPage from './pages/auth/ForgotPasswordPage';
import LoginPage from './pages/auth/LoginPage';
import SignupPage from './pages/auth/SignupPage';
import VerifyOtpPage from './pages/auth/VerifyOtpPage';
import OfficerDashboardPage from './pages/officer/OfficerDashboardPage';
import OfficerDrivesPage from './pages/officer/OfficerDrivesPage';
import OfficerRoundsPage from './pages/officer/OfficerRoundsPage';
import OfficerStudentsPage from './pages/officer/OfficerStudentsPage';
import StudentApplicationsPage from './pages/student/StudentApplicationsPage';
import StudentDrivesPage from './pages/student/StudentDrivesPage';
import StudentProfilePage from './pages/student/StudentProfilePage';
import { ThemeProvider } from './theme/ThemeContext';

function HomeRoute() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600 dark:bg-[#090d16] dark:text-slate-300">
        Loading session...
      </div>
    );
  }
  if (!user) return <LandingPage />;
  if (user.groups.includes('Officer')) return <Navigate to="/officer/dashboard" replace />;
  return <Navigate to="/student/drives" replace />;
}

function RoleRoute({ allowedRole, children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-600 dark:bg-[#090d16] dark:text-slate-300">
        Loading session...
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  if (!user.groups.includes(allowedRole)) {
    return <HomeRoute />;
  }
  return children;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomeRoute />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/signup" element={<SignupPage />} />
      <Route path="/verify-otp" element={<VerifyOtpPage />} />
      <Route path="/forgot-password" element={<ForgotPasswordPage />} />

      <Route
        path="/student/drives"
        element={
          <RoleRoute allowedRole="Student">
            <StudentDrivesPage />
          </RoleRoute>
        }
      />
      <Route
        path="/student/applications"
        element={
          <RoleRoute allowedRole="Student">
            <StudentApplicationsPage />
          </RoleRoute>
        }
      />
      <Route
        path="/student/profile"
        element={
          <RoleRoute allowedRole="Student">
            <StudentProfilePage />
          </RoleRoute>
        }
      />
      <Route
        path="/officer/dashboard"
        element={
          <RoleRoute allowedRole="Officer">
            <OfficerDashboardPage />
          </RoleRoute>
        }
      />
      <Route
        path="/officer/students"
        element={
          <RoleRoute allowedRole="Officer">
            <OfficerStudentsPage />
          </RoleRoute>
        }
      />
      <Route
        path="/officer/drives"
        element={
          <RoleRoute allowedRole="Officer">
            <OfficerDrivesPage />
          </RoleRoute>
        }
      />
      <Route
        path="/officer/rounds"
        element={
          <RoleRoute allowedRole="Officer">
            <OfficerRoundsPage />
          </RoleRoute>
        }
      />

      <Route path="*" element={<HomeRoute />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <AppRoutes />
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
