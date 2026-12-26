'use client';

import { useEffect, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { hasRole } from '@/config/adminMenu';
import type { HomePanel } from '@/lib/panel/home';
import HomeView, { type Questions } from './HomeView';
import { Failure, Skeleton } from './ui/kit';
import { askPanel, usePanelData } from './ui/usePanelData';

/** Mercado Libre answers slower than the shop: the rest of the page does not wait for it. */
function useQuestions(wanted: boolean): Questions {
  const [questions, set] = useState<Questions>({ total: 0 });
  useEffect(() => {
    if (!wanted) return;
    const stop = new AbortController();
    set('asking');
    askPanel<{ total: number; questions: { text: string }[] }>('/api/admin/meli/channel', { method: 'POST', body: JSON.stringify({ action: 'questions', status: 'UNANSWERED', offset: 0 }), signal: stop.signal })
      .then(({ total, questions: [first] }) => set({ total, first: first?.text }))
      .catch(() => { if (!stop.signal.aborted) set('failed'); });
    return () => stop.abort();
  }, [wanted]);
  return questions;
}

export default function AdminHomePage() {
  const { user } = useAuth();
  const { data, error, reload } = usePanelData<HomePanel>('/api/admin/stats');
  const questions = useQuestions(!!user && hasRole(user.role, 'ADMIN'));
  const [denied, setDenied] = useState(false);
  useEffect(() => setDenied(new URLSearchParams(window.location.search).has('forbidden')), []);

  return (
    <>
      {denied && <p role="alert" className="mb-4 rounded-2xl bg-(--warn-faint) p-4 text-sm font-medium text-(--warn)">Tu usuario no puede abrir esa pantalla. Pídele el permiso al administrador principal.</p>}
      {error && <div className="mb-4"><Failure message={error} onRetry={reload} /></div>}
      {data ? <HomeView panel={data} questions={questions} now={Date.now()} /> : !error && (
        <div role="status" aria-label="Cargando el inicio">
          <Skeleton className="mb-6 h-9 w-64" />
          <div className="grid gap-4 sm:gap-5 lg:grid-cols-[1.25fr_1fr]"><Skeleton className="h-96" /><Skeleton className="h-96" /><Skeleton className="h-72" /><Skeleton className="h-72" /></div>
        </div>
      )}
    </>
  );
}
