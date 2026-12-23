'use client';

import { useState } from 'react';
import { Button, Select } from 'antd';
import { ArrowRightOutlined } from '@ant-design/icons';
import { comparison, metricValue, periods, type Analysis, type Metric } from '@/lib/meli/analytics';
import { formatCurrency as money } from '@/utils/formatCurrency';

const labels = { gross: 'Ventas pagadas', net: 'Neto de venta', contribution: 'Contribución', margin: 'Margen' };
const metrics = Object.keys(labels) as Metric[];
const date = new Intl.DateTimeFormat('es-CO', { day: 'numeric', month: 'short', timeZone: 'America/Bogota' });
const full = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeZone: 'America/Bogota' });
export const percent = (n: number | null) => n == null ? '—' : n.toLocaleString('es-CO', { maximumFractionDigits: 1 }) + ' %';
const display = (value: number | null, key: Metric) => value == null ? '—' : key === 'margin' ? percent(value) : money(value);
const span = (a: number,b: number) => date.format(a) === date.format(b) ? date.format(a) : date.format(a) + ' – ' + date.format(b);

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
  const notes = {
    gross: total.paid + (total.paid === 1 ? ' orden' : ' órdenes') + (total.grossCount < total.paid ? ' · Parcial' : ''),
    net: total.included + ' con neto · ' + total.estimated + ' estimadas',
    contribution: total.covered + ' de ' + total.paid + ' confirmadas',
    margin: 'Sobre ' + money(total.grossCovered) + ' con costos',
  };
  return <>
    <div className="mc-heading">
      <div><h2>Rendimiento del canal</h2>
        <small>{days ? full.format(period.start) + ' – ' + full.format(period.end) : 'Todas las órdenes importadas'} · Bogotá · COP</small>
      </div>
      <div className="mc-actions"><Select aria-label="Período de ventas" options={periods} value={days}
        onChange={value => { setDays(value); select(undefined); }} />
        <Button onClick={report}>Ver reporte <ArrowRightOutlined /></Button></div>
    </div>
    <div className="mc-metrics" role="group" aria-label="Indicador de la gráfica">
      {metrics.map(key => {
        const delta = comparison(total,prior,key);
        return <button key={key} type="button" aria-pressed={metric === key} onClick={() => setMetric(key)}>
          <span>{labels[key]}</span>
          <strong>{display(metricValue(total,key),key)}</strong><small>{notes[key]}</small>
          {!!days && <small className={delta ? delta.value < 0 ? 'mc-negative' : 'mc-positive' : ''}>
            {delta ? (delta.value > 0 ? '+' : '') + (delta.unit === 'COP' ? money(delta.value) :
              delta.value.toLocaleString('es-CO',{maximumFractionDigits:1}) + ' ' + delta.unit) + ' vs. anterior'
              : !prior.paid ? 'Sin ventas anteriores' : 'Sin base comparable'}
          </small>}
        </button>;
      })}
    </div>
    <section className="mc-plot">
      <div className="mc-heading">
        <h3>{labels[metric]} por período</h3>
        <div className="mc-key"><span>Actual</span>{!!days && <span>Anterior · {span(period.previousStart, period.previousEnd)}</span>}</div>
      </div>
      <div className="mc-chart" role="group" aria-label="Selecciona una fecha para ver sus importes">
        {buckets.map((bucket,i) => {
          const name = span(bucket.start,bucket.end);
          const description = name + ' · ' + series[i].map(v => display(v,metric)).join(' / ');
          return <button key={bucket.start} type="button" aria-pressed={i === index}
            aria-label={description} title={description} onPointerEnter={e => { if (e.pointerType === 'mouse') select(i); }} onClick={() => select(i)} onFocus={() => select(i)}>
            <span className="mc-bars">
              <i className="mc-axis" style={{ bottom: zero + '%' }} />
              {series[i].map((value,j) => <i key={j} className={'mc-bar mc-bar-' + j}
                style={{ bottom: (zero + Math.min(0,value ?? 0) * 100 / range) + '%',
                  height: Math.abs(value ?? 0) * 100 / range + '%', minHeight: value ? 3 : 0 }} />)}
            </span>
            <small>{date.format(bucket.start)}</small>
          </button>;
        })}
      </div>
      <div className="mc-readout" aria-live="polite">
        <b>{span(chosen.start,chosen.end)}</b>
        <span>Actual <b>{display(series[index][0],metric)}</b></span>
        {!!days && <span>Anterior <b>{display(series[index][1],metric)}</b></span>}
        <span>{chosen.current.paid} pedidos · {chosen.current.covered} con costos completos</span>
      </div>
      <p>Ticket promedio <b>{total.ticket == null ? '—' : money(total.ticket)}</b> · Comisión <b>{total.commissionCount ? money(total.commission) : '—'}</b> · Flete <b>{total.shippingCount ? money(total.shipping) : '—'}</b></p>
      {!!days && !!prior.paid && <p>Período anterior · {prior.paid} órdenes · {labels[metric]} <b>{display(metricValue(prior,metric),metric)}</b>
        {(metric === 'margin' || metric === 'contribution') && ' · ' + prior.covered + ' con costos completos'}</p>}
      {(total.unsettled > 0 || total.grossCount !== total.paid) && <p className="mc-negative">Totales parciales · {total.included} de {total.paid} ventas con neto calculable.</p>}
      <small>Solo ventas pagadas sin reembolsos. El neto incluye estimaciones. La contribución y el margen usan ventas con todos los cargos y costos confirmados.
        {!!days && ' Se compara hasta la misma hora del período anterior.'}
        {!!view.undated && ' Hay ' + view.undated + ' ventas sin fecha, disponibles solo en el historial y fuera de la gráfica.'}</small>
    </section>
  </>;
}
