import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export interface AdminUser {
  id: number;
  name: string;
  email: string;
  role: string;
}

interface AuthContextValue {
  token: string | null;
  user: AdminUser | null;
  isAuthenticated: boolean;
  authLoading: boolean;
  login: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => Promise<void>;
  authFetch: (input: string, init?: RequestInit) => Promise<Response>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  // Primary session lives in HttpOnly cookie (`pk_admin_session`); optional in-memory token mirrors same session
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AdminUser | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);

  // Restore active admin session across page reloads from HttpOnly cookie
  useEffect(() => {
    let active = true;
    fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'include',
    })
      .then(async (res) => {
        if (!active) return;
        if (!res.ok) {
          setUser(null);
          setToken(null);
          return;
        }
        const data = await res.json();
        if (active && data?.user) {
          setUser(data.user);
        }
      })
      .catch(() => {
        if (active) {
          setUser(null);
          setToken(null);
        }
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { ok: false, error: data?.error || 'Invalid email or password.' };
      }
      setToken(typeof data.token === 'string' ? data.token : null);
      setUser(data.user ?? null);
      return { ok: true };
    } catch {
      return { ok: false, error: 'Unable to reach server. Please try again.' };
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      const headers = new Headers({
        'X-Requested-With': 'XMLHttpRequest',
      });
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
        headers,
      });
    } catch {
      // Clear local state even if network request fails
    } finally {
      setToken(null);
      setUser(null);
    }
  }, [token]);

  const authFetch = useCallback(
    async (input: string, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      headers.set('X-Requested-With', 'XMLHttpRequest');
      if (!headers.has('Content-Type') && init?.body && !(init.body instanceof FormData)) {
        headers.set('Content-Type', 'application/json');
      }
      const res = await fetch(input, {
        ...init,
        credentials: 'include',
        headers,
      });
      if (res.status === 401) {
        setToken(null);
        setUser(null);
      }
      return res;
    },
    [token]
  );

  return (
    <AuthContext.Provider
      value={{
        token,
        user,
        isAuthenticated: Boolean(user),
        authLoading,
        login,
        logout,
        authFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
