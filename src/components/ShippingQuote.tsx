'use client';

import { useState } from 'react';
import colombia from '@/data/colombia.json';
import { estimateShippingWithConfig } from '@/config/shippingRates';
import { useShippingConfig } from '@/hooks/useShippingConfig';
import { formatCurrency } from '@/utils/formatCurrency';

export default function ShippingQuote({ subtotal }: { subtotal: number }) {
  const { config } = useShippingConfig();
  const [department, setDepartment] = useState('');
  const [city, setCity] = useState('');
  const cities = colombia.find(entry => entry.departamento === department)?.ciudades ?? [];
  const quote = estimateShippingWithConfig(department, 'WOMPI', subtotal, config);
  const selectStyle = 'mt-1 block w-full rounded-lg border border-slate-300 bg-white p-2 text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-white';

  if (quote.isFreeBase) return <p className="text-sm font-semibold text-green-700 dark:text-green-400">Envío gratis para este pedido</p>;

  return (
    <details className="rounded-lg border border-slate-300 p-3 text-sm dark:border-slate-700">
      <summary className="cursor-pointer font-semibold">Calcular envío a mi municipio</summary>
      <p className="my-2">Envío gratis desde {formatCurrency(config.freeShippingThreshold)}.</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <label>Departamento
          <select aria-label="Departamento" className={selectStyle} value={department} onChange={event => { setDepartment(event.target.value); setCity(''); }}>
            <option value="">Selecciona el departamento</option>
            {colombia.map(({ departamento }) => <option key={departamento}>{departamento}</option>)}
          </select>
        </label>
        <label>Municipio
          <select aria-label="Municipio" className={selectStyle} value={city} disabled={!department} onChange={event => setCity(event.target.value)}>
            <option value="">Selecciona el municipio</option>
            {cities.map(name => <option key={name}>{name}</option>)}
          </select>
        </label>
      </div>
      <p aria-live="polite" className="mt-2 font-semibold">
        {city && (quote.regionLabel ? `Envío a ${city} · ${formatCurrency(quote.total)}` : 'Consulta con el taller la tarifa para este destino.')}
      </p>
    </details>
  );
}
