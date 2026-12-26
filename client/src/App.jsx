import { Routes, Route, Navigate } from 'react-router-dom';
import { ConfigProvider } from './context/ConfigContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DropdownProvider } from './context/DropdownContext';
import { Spinner } from './components/common/Misc';

import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import LarSection1 from './pages/LarSection1';
import AmpPage from './pages/AmpPage';
import ResPage from './pages/ResPage';
import IafPage from './pages/IafPage';
import LcwPage from './pages/LcwPage';
import SettingsPage from './pages/SettingsPage';
import UsersPage from './pages/UsersPage';

function ProtectedRoute({ children, roles }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && user.role !== 'Admin' && !roles.includes(user.role)) {
    return <Navigate to="/dashboard" replace />;
  }
  return children;
}

function AppRoutes() {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/dashboard" replace /> : <Login />} />
      <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
      <Route path="/lar/new" element={<ProtectedRoute><LarSection1 /></ProtectedRoute>} />
      <Route path="/lar/:id" element={<ProtectedRoute><LarSection1 /></ProtectedRoute>} />
      <Route path="/lar/:id/amp" element={<ProtectedRoute><AmpPage /></ProtectedRoute>} />
      <Route path="/lar/:id/res" element={<ProtectedRoute><ResPage /></ProtectedRoute>} />
      <Route path="/lar/:id/iaf" element={<ProtectedRoute><IafPage /></ProtectedRoute>} />
      <Route path="/lar/:id/lcw" element={<ProtectedRoute><LcwPage /></ProtectedRoute>} />
      <Route path="/settings" element={<ProtectedRoute roles={['Admin']}><SettingsPage /></ProtectedRoute>} />
      <Route path="/users" element={<ProtectedRoute roles={['Admin']}><UsersPage /></ProtectedRoute>} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default function App() {
  return (
    <ConfigProvider>
      <AuthProvider>
        <DropdownProvider>
          <AppRoutes />
        </DropdownProvider>
      </AuthProvider>
    </ConfigProvider>
  );
}
