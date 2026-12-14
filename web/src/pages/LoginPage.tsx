import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ApiError } from '../api';
import { homeFor, useAuth } from '../auth';
import { STAGES } from '../types';

const DEMOS = [
  { label: 'Alex Rivera', role: 'Customer', email: 'customer@demo.io' },
  { label: 'Sam Patel', role: 'Support / QA', email: 'support@demo.io' },
  { label: 'Jordan Lee', role: 'Support / QA', email: 'qa@demo.io' },
  { label: 'Riley Chen', role: 'Developer', email: 'dev@demo.io' },
  { label: 'Casey Brooks', role: 'Developer', email: 'dev2@demo.io' },
  { label: 'Taylor Morgan', role: 'Admin', email: 'admin@demo.io' },
];

export function LoginPage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(nextEmail = email, nextPassword = password) {
    setBusy(true);
    setError(null);
    try {
      const user = await auth.login(nextEmail, nextPassword);
      navigate(homeFor(user.role));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-screen">
      <aside className="auth-aside">
        <div>
          <strong>Bridgedesk</strong>
          <h1>The customer conversation and the engineering work stay on one ticket.</h1>
          <p>Support, QA, and developers share a single record from the first reply through deploy and closure.</p>
          <ol className="stage-index">
            {STAGES.map((stage, index) => (
              <li key={stage}><b>{index + 1}</b> {stage}</li>
            ))}
          </ol>
        </div>
      </aside>
      <form
        className="auth-panel stack"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <h2>Sign in</h2>
        {error && <div className="banner error" role="alert">{error}</div>}
        <label className="field">Email
          <input type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        <label className="field">Password
          <input type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
        </label>
        <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="hint">New here? <Link to="/register">Create an account</Link></p>
        <details>
          <summary>Seeded demo accounts</summary>
          <p className="hint">Password for every seeded account: Password123!</p>
          <div className="demo-grid">
            {DEMOS.map((demo) => (
              <button
                key={demo.email}
                type="button"
                disabled={busy}
                onClick={() => {
                  setEmail(demo.email);
                  setPassword('Password123!');
                  void submit(demo.email, 'Password123!');
                }}
              >
                {demo.label}
                <small>{demo.role}</small>
              </button>
            ))}
          </div>
        </details>
      </form>
    </div>
  );
}
