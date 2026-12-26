import type { ReactNode } from 'react';
import { AuthProvider } from '@/context/AuthContext';
import Shell from './ui/Shell';
import './ui/panel.css';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <AuthProvider initialUser={null}>
      <Shell>{children}</Shell>
    </AuthProvider>
  );
}
