import { useEffect, useRef, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { homeFor, useAuth } from './auth';
import { LoadingScreen } from './components/Bits';
import { BoardPage } from './pages/BoardPage';
import { CrmPage } from './pages/CrmPage';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { RegisterPage } from './pages/RegisterPage';
import { SettingsPage } from './pages/SettingsPage';
import { TicketPage } from './pages/TicketPage';
import type { Role } from './types';

function Guard({ roles, children }: { roles?: Role[]; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return children;
}

function GuestOnly({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (user) return <Navigate to={homeFor(user.role)} replace />;
  return children;
}

function Home() {
  const { user, loading } = useAuth();
  if (loading) return <LoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={homeFor(user.role)} replace />;
}

function LogoutRoute() {
  const { logout } = useAuth();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void logout().finally(() => window.location.assign('/login'));
  }, [logout]);
  return <LoadingScreen />;
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
        <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
        <Route path="/board" element={<Guard roles={['support_qa', 'developer', 'admin']}><BoardPage /></Guard>} />
        <Route path="/crm" element={<Guard><CrmPage /></Guard>} />
        <Route path="/crm/:id" element={<Guard><TicketPage surface="crm" /></Guard>} />
        <Route path="/tickets/:id" element={<Guard><TicketPage surface="workspace" /></Guard>} />
        <Route path="/dashboard" element={<Guard roles={['admin']}><DashboardPage /></Guard>} />
        <Route path="/settings" element={<Guard roles={['admin']}><SettingsPage /></Guard>} />
        <Route path="/logout" element={<LogoutRoute />} />
        <Route path="/" element={<Home />} />
        <Route path="*" element={<Guard><p className="content">That page does not exist. <a href="/">Go back</a>.</p></Guard>} />
      </Routes>
    </BrowserRouter>
  );
}
