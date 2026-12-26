'use client';

import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import type { AdminSessionUser } from '@/types/auth';

interface AuthContextType {
  user: AdminSessionUser | null;
  setUser: (user: AdminSessionUser | null) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

/** Who opened the panel. */
export function AuthProvider({ children, initialUser }: { children: ReactNode; initialUser: AdminSessionUser | null }) {
  const [user, setUser] = useState(initialUser);
  const router = useRouter();

  // The pages are the same for everybody, so the browser asks who is there.
  useEffect(() => {
    if (user) return;
    const stop = new AbortController();
    fetch('/api/admin/me', { cache: 'no-store', signal: stop.signal }).then((response) => {
      // The account no longer opens the panel and its session has just been taken away: the server asks to sign in.
      if (response.status === 401 && window.location.pathname !== '/admin/login') window.location.reload();
      return response.ok ? response.json() : null;
    }).then((answer: { user: AdminSessionUser | null } | null) => { if (answer?.user) setUser(answer.user); })
      .catch(() => { /* Without an answer the menu stays empty, and each screen says what happened. */ });
    return () => stop.abort();
  }, [user]);

  const logout = async () => {
    try {
      const response = await fetch('/api/admin/logout', { method: 'POST' });
      if (!response.ok) throw new Error(response.statusText);
      setUser(null);
      router.push('/admin/login');
    } catch (error) {
      console.error('No se pudo cerrar la sesión:', error);
      toast.error('No se pudo cerrar la sesión. Intenta otra vez.');
    }
  };

  return <AuthContext.Provider value={{ user, setUser, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth debe ser usado dentro de un AuthProvider');
  return context;
}
