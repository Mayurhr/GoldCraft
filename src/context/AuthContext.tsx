import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, registerUnauthorizedHandler, setAuthToken } from '../services/api';
import type { AuthUser } from '../types';

interface AuthStatusInfo {
  initialized: boolean;
  envAdminConfigured: boolean;
  shopName: string;
  tagline: string;
  dbEngine: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  status: AuthStatusInfo | null;
  loading: boolean;
  refreshStatus: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<void>;
  setupAdmin: (payload: {
    name: string;
    username?: string;
    email: string;
    phone: string;
    password: string;
    loadDemoData: boolean;
  }) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [status, setStatus] = useState<AuthStatusInfo | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshStatus = useCallback(async () => {
    try {
      const info = await apiRequest<AuthStatusInfo>('/auth/status', { skipAuthRedirect: true });
      setStatus(info);
    } catch {
      setStatus({
        initialized: true,
        envAdminConfigured: false,
        shopName: 'Shri Sidhi Vinayaka',
        tagline: 'BIS Hallmarked Gold & Fine Silver Jewellery',
        dbEngine: 'local_fallback',
      });
    }
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(() => {
      setAuthToken(null);
      setUser(null);
    });
    refreshStatus().finally(() => setLoading(false));
  }, [refreshStatus]);

  const login = useCallback(async (identifier: string, password: string) => {
    const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/login', {
      method: 'POST',
      body: { identifier, password },
      skipAuthRedirect: true,
    });
    setAuthToken(res.token);
    setUser(res.user);
  }, []);

  const setupAdmin = useCallback(
    async (payload: {
      name: string;
      username?: string;
      email: string;
      phone: string;
      password: string;
      loadDemoData: boolean;
    }) => {
      const res = await apiRequest<{ token: string; user: AuthUser }>('/auth/setup', {
        method: 'POST',
        body: payload,
        skipAuthRedirect: true,
      });
      setAuthToken(res.token);
      setUser(res.user);
      await refreshStatus();
    },
    [refreshStatus]
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST', skipAuthRedirect: true });
    } catch {
      // ignore if already expired
    }
    setAuthToken(null);
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, status, loading, refreshStatus, login, setupAdmin, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
