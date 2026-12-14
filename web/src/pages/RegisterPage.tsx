import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../api';
import { homeFor, useAuth } from '../auth';
import { roleLabel } from '../format';
import type { Role } from '../types';

const ROLES: Role[] = ['customer', 'support_qa', 'developer', 'admin'];

export function RegisterPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<Role | ''>('');
  const [companyName, setCompanyName] = useState('');
  const [companyRole, setCompanyRole] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <div className="auth-screen">
      <aside className="auth-aside">
        <div>
          <strong>Bridgedesk</strong>
          <h1>Pick the desk you work from.</h1>
          <p>Customers write in. Support and QA triage, test, and confirm. Developers pick up work. Admins set the clocks.</p>
        </div>
      </aside>
      <form
        className="auth-panel stack"
        onSubmit={(event) => {
          event.preventDefault();
          if (!role) {
            setError('Choose a role.');
            return;
          }
          setBusy(true);
          setError(null);
          auth.register({
            fullName,
            email,
            password,
            role,
            companyName: role === 'customer' ? companyName : undefined,
            companyRole: role === 'customer' ? companyRole : undefined,
          })
            .then((user) => navigate(homeFor(user.role)))
            .catch((err: unknown) => setError(err instanceof ApiError ? err.message : 'Could not create the account.'))
            .finally(() => setBusy(false));
        }}
      >
        <h2>Create an account</h2>
        {error && <div className="banner error" role="alert">{error}</div>}
        <label className="field">Full name
          <input value={fullName} onChange={(event) => setFullName(event.target.value)} required minLength={2} />
        </label>
        <label className="field">Email
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        <label className="field">Password
          <input type="password" value={password} onChange={(event) => setPassword(event.target.value)} required minLength={8} />
        </label>
        <div className="field">
          <span>Role</span>
          <div className="role-grid">
            {ROLES.map((item) => (
              <button key={item} type="button" className={role === item ? 'role-card active' : 'role-card'} onClick={() => setRole(item)}>
                {roleLabel(item)}
                <small>{item}</small>
              </button>
            ))}
          </div>
        </div>
        {role === 'customer' && (
          <>
            <label className="field">Company name
              <input value={companyName} onChange={(event) => setCompanyName(event.target.value)} required minLength={2} placeholder="Northwind Commerce" />
            </label>
            <label className="field">Role at the company
              <input value={companyRole} onChange={(event) => setCompanyRole(event.target.value)} required minLength={2} placeholder="Finance lead" />
              <span className="hint">Their job at that company, such as Finance lead. Separate from the Bridgedesk role.</span>
            </label>
          </>
        )}
        <button className="btn primary" type="submit" disabled={busy || !role}>{busy ? 'Creating…' : 'Create account'}</button>
        <p className="hint">Already registered? <Link to="/login">Sign in</Link></p>
      </form>
    </div>
  );
}
