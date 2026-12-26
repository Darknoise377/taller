'use client';

import { useState } from 'react';
import { Button, Select } from 'antd';
import { metricValue, periods, type Analysis, type Measures, type Metric } from '@/lib/meli/analytics';
import { dayName, daysName, spanWords } from '@/lib/panel/period';
import { formatCurrency as money } from '@/utils/formatCurrency';
import { plural } from '../../ui/charts';

const LABELS = { gross: 'Vendido', net: 'Recibes', contribution: 'Ganancia', margin: 'Ganancia sobre lo vendido' };
const METRICS = Object.keys(LABELS) as Metric[];
export const percent = (n: number | null) => n == null ? '—' : n.toLocaleString('es-CO', { maximumFractionDigits: 1 }) + ' %';
const display = (value: number | null, key: Metric) => value == null ? '—' : key === 'margin' ? percent(value) : money(value);
const sales = (count: number) => plural(count, 'venta', 'ventas');

/** What an amount counts, or what it needs to be whole. */
function note({ paid, grossCount, included, estimated, covered }: Measures, key: Metric): string {
  if (key === 'gross') return grossCount < paid ? `De ${grossCount} de ${sales(paid)}` : sales(paid);
  if (key === 'net') return included < paid ? `De ${included} de ${sales(paid)}` : estimated ? `Aproximado en ${sales(estimated)}` : 'Sin la comisión ni el envío';
  if (!paid) return 'Sin ventas';
  return covered === paid ? 'Sin el costo ni la preparación' : covered ? `De ${covered} de ${sales(paid)}` : `Falta el costo de ${sales(paid)}`;
}

export function MeliPerformance({ view, days, setDays, report }: {
  view: Analysis; days: number; setDays: (value: number) => void; report: () => void;
}) {
  const [metric, setMetric] = useState<Metric>('gross');
  const [selection, select] = useState<number>();
  const { total, prior, buckets, window: period } = view;
  const index = selection != null && selection < buckets.length ? selection : buckets.length - 1;
  const chosen = buckets[index];
  const series = buckets.map(bucket => [metricValue(bucket.current, metric), ...(days ? [metricValue(bucket.prior, metric)] : [])]);
  const values = series.flat().map(v => v ?? 0);
  const max = Math.max(0, ...values), min = Math.min(0, ...values);
  const range = max - min || 1;
  const zero = -min * 100 / range;
  return <>
    <div className="mc-heading">
      <div><h2>Cómo va la venta</h2>
        <small>{days ? spanWords(period.start, period.end).replace(/^./, (letter) => letter.toUpperCase()) : 'Desde la primera venta'}</small>
      </div>
      <div className="mc-actions"><Select aria-label="Período de ventas" options={periods} value={days}
        onChange={value => { setDays(value); select(undefined); }} />
        <Button onClick={report}>Ver venta por venta</Button></div>
    </div>
    <div className="mc-metrics" role="group" aria-label="Qué muestra la gráfica">
      {METRICS.map(key => {
        const value = metricValue(total, key), before = prior.paid ? metricValue(prior, key) : null;
        return <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)}>
          <span>{LABELS[key]}</span>
          {value != null && <strong>{display(value, key)}</strong>}<small>{note(total, key)}</small>
          {!!days && (prior.paid ? before != null && <small>Antes: {display(before, key)}</small> : key === 'gross' && <small>Antes: sin ventas</small>)}
        </button>;
      })}
    </div>
    <section className="mc-plot">
      <div className="mc-heading">
        <h3>{LABELS[metric]} por fechas</h3>
        {!!days && <div className="mc-key"><span>Ahora</span><span>Antes, {daysName(period.previousStart, period.previousEnd)}</span></div>}
      </div>
      <div className="mc-chart" role="group" aria-label="Elige una fecha para ver sus valores">
        {buckets.map((bucket, i) => {
          const description = `${daysName(bucket.start, bucket.end)}: ${series[i].map((v, j) => `${j ? 'antes ' : ''}${display(v, metric)}`).join(', ')}`;
          return <button key={bucket.start} type="button" aria-pressed={i === index}
            aria-label={description} title={description} onPointerEnter={e => { if (e.pointerType === 'mouse') select(i); }} onClick={() => select(i)} onFocus={() => select(i)}>
            <span className="mc-bars">
              <i className="mc-axis" style={{ bottom: zero + '%' }} />
              {series[i].map((value, j) => <i key={j} className={'mc-bar mc-bar-' + j}
                style={{ bottom: (zero + Math.min(0, value ?? 0) * 100 / range) + '%',
                  height: Math.abs(value ?? 0) * 100 / range + '%', minHeight: value ? 3 : 0 }} />)}
            </span>
            <small>{dayName(bucket.start).replace(/^(\d+) de (...).*/, '$1 $2')}</small>
          </button>;
        })}
      </div>
      <div className="mc-readout" aria-live="polite">
        <b>{daysName(chosen.start, chosen.end)}</b>
        <span>{days ? 'Ahora' : LABELS[metric]} <b>{display(series[index][0], metric)}</b></span>
        {!!days && <span>Antes <b>{display(series[index][1], metric)}</b></span>}
        <span>{sales(chosen.current.paid)}</span>
      </div>
      <p className="mc-readings">
        <span>Promedio por venta <b>{total.ticket == null ? '—' : money(total.ticket)}</b></span>
        <span>Comisión <b>{total.commissionCount ? money(total.commission) : '—'}</b></span>
        <span>Envíos que pagaste <b>{total.shippingCount ? money(total.shipping) : '—'}</b></span>
      </p>
      <small>Cuenta las ventas pagadas y sin reembolso. La ganancia sale solo de las que tienen escrito lo que costaron.
        {!!view.undated && ` ${view.undated === 1 ? 'Una venta no tiene fecha y solo aparece' : `${view.undated} ventas no tienen fecha y solo aparecen`} en «Historial».`}</small>
    </section>
  </>;
}
