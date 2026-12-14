import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { homeFor, useAuth } from '../auth';
import { personName, roleLabel } from '../format';

export function Shell({ title, actions, children }: { title: string; actions?: ReactNode; children: ReactNode }) {
  const { user, logout } = useAuth();
  const location = useLocation();
  if (!user) return null;

  const inbox = { to: '/crm', label: user.role === 'customer' ? 'My requests' : 'Inbox', active: location.pathname.startsWith('/crm') };
  const board = { to: '/board', label: 'Board', active: location.pathname.startsWith('/board') || location.pathname.startsWith('/tickets') };
  const dashboard = { to: '/dashboard', label: 'Dashboard', active: location.pathname.startsWith('/dashboard') };
  const settings = { to: '/settings', label: 'SLA settings', active: location.pathname.startsWith('/settings') };
  const items = user.role === 'customer'
    ? [inbox]
    : user.role === 'developer'
      ? [board, inbox]
      : user.role === 'admin'
        ? [inbox, board, dashboard, settings]
        : [inbox, board];

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Link to={homeFor(user.role)} className="brand" style={{ textDecoration: 'none', color: 'inherit' }}>
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="7" fill="#d7efe9" />
            <path d="M7 22V15h18v7M7 15c0-5 18-5 18 0" fill="none" stroke="#1c2421" strokeWidth="2" />
          </svg>
          <div>
            <strong>Bridgedesk</strong>
            <span>One ticket, both desks</span>
          </div>
        </Link>
        <nav className="nav-links" aria-label="Primary">
          {items.map((item) => (
            <Link key={item.to} to={item.to} className={item.active ? 'nav-link active' : 'nav-link'}>
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="userbox">
          <strong>{personName(user.fullName)}</strong>
          <p>{roleLabel(user.role)}</p>
          <button className="btn ghost" type="button" onClick={() => void logout().then(() => window.location.assign('/login'))}>
            Logout
          </button>
        </div>
      </aside>
      <div className="main">
        <header className="topbar">
          <h1>{title}</h1>
          {actions}
        </header>
        <div className="content">{children}</div>
      </div>
    </div>
  );
}
