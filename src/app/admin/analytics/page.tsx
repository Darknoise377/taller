'use client';

import { Suspense } from 'react';
import { PERIODS, readDays } from '@/lib/panel/period';
import type { Statistics } from '@/lib/panel/statistics';
import { Choice, Failure, PageHeader, Skeleton, Tabs } from '../ui/kit';
import { useAddress } from '../ui/useAddress';
import { usePanelData } from '../ui/usePanelData';
import StatisticsView, { PARTS } from './StatisticsView';

const Waiting = () => (
  <div role="status" aria-label="Cargando las estadísticas" className="grid gap-4 sm:gap-5">
    <Skeleton className="h-28" /><Skeleton className="h-80" /><div className="grid gap-4 sm:gap-5 lg:grid-cols-2"><Skeleton className="h-96" /><Skeleton className="h-96" /></div>
  </div>
);
const periods = PERIODS.map(({ days, label }) => ({ value: days, label }));

function Screen() {
  const { params, show } = useAddress();
  const days = readDays(params.get('dias')), part = PARTS.find(({ id }) => id === params.get('ver'))?.id ?? 'ventas';
  const { data, error, loading, reload } = usePanelData<Statistics>(`/api/admin/statistics?dias=${days}`);

  return (
    <>
      <PageHeader title="Estadísticas" text={part === 'inventario' ? 'Según lo vendido y visto en los últimos 90 días.' : undefined}>
        {part !== 'inventario' && <Choice label="Período" options={periods} value={days} onChange={(value) => show({ dias: value })} />}
      </PageHeader>
      <Tabs label="Qué quieres ver" tabs={PARTS} value={part} onChange={(id) => show({ ver: id })} />
      <div role="tabpanel" id={`parte-${part}`} aria-labelledby={`ver-${part}`} aria-busy={loading} className={`mt-5 transition-opacity ${loading && data ? 'opacity-50' : ''}`}>
        {error && <div className="mb-4"><Failure message={error} onRetry={reload} /></div>}
        {data ? <StatisticsView data={data} part={part} now={Date.now()} /> : !error && <Waiting />}
      </div>
    </>
  );
}

export default function StatisticsPage() {
  return <Suspense fallback={<Waiting />}><Screen /></Suspense>;
}
