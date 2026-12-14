import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, clearToken, getToken, setToken } from './api';
import type { Role, SessionUser } from './types';

interface RegisterInput {
  fullName: string;
  email: string;
  password: string;
  role: Role;
  companyName?: string;
  companyRole?: string;
}

interface AuthContextValue {
  user: SessionUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<SessionUser>;
  register: (input: RegisterInput) => Promise<SessionUser>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function homeFor(role: Role): string {
  if (role === 'customer' || role === 'support_qa') return '/crm';
  if (role === 'admin') return '/dashboard';
  return '/board';
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const onUnauthorized = () => setUser(null);
    window.addEventListener('bridgedesk:unauthorized', onUnauthorized);
    return () => window.removeEventListener('bridgedesk:unauthorized', onUnauthorized);
  }, []);

  useEffect(() => {
    if (!getToken()) {
      setLoading(false);
      return;
    }
    api<{ user: SessionUser }>('/auth/me')
      .then((result) => setUser(result.user))
      .catch(() => clearToken())
      .finally(() => setLoading(false));
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      async login(email, password) {
        const result = await api<{ token: string; user: SessionUser }>('/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setToken(result.token);
        setUser(result.user);
        return result.user;
      },
      async register(input) {
        const result = await api<{ token: string; user: SessionUser }>('/auth/register', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        setToken(result.token);
        setUser(result.user);
        return result.user;
      },
      async logout() {
        try {
          await api('/auth/logout', { method: 'POST' });
        } finally {
          clearToken();
          setUser(null);
        }
      },
    }),
    [user, loading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider is missing.');
  return value;
}
