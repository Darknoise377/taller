'use client';

import { useMemo } from 'react';
import { colombiaDay, type ShippingConfig } from '@/config/shippingRates';
import { Failure, PageHeader, Skeleton } from '../ui/kit';
import { askPanel, usePanelData } from '../ui/usePanelData';
import ShippingForm from './ShippingForm';

type Settings = { shippingRules: ShippingConfig };

export default function ShippingPage() {
  const { data, error, reload, change } = usePanelData<Settings>('/api/store-settings'), today = useMemo(() => colombiaDay(), []);
  const save = async (config: ShippingConfig) => {
    await askPanel('/api/admin/store-settings', { method: 'PUT', body: JSON.stringify({ shipping_rules: config }) });
    change(() => ({ shippingRules: config }));
  };
  return (
    <>
      <PageHeader title="Envíos y campaña" />
      {error && <Failure message={error} onRetry={reload} />}
      {data ? <ShippingForm saved={data.shippingRules} today={today} onSave={save} /> : !error && <div role="status" aria-label="Cargando los envíos" className="grid gap-4 xl:grid-cols-2"><Skeleton className="h-96" /><Skeleton className="h-96" /></div>}
    </>
  );
}
