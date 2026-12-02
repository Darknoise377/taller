import { formatCurrency } from '@/utils/formatCurrency';
import type { summarizeOrders } from '@/lib/meli/orderAmounts';

export default function FinancialSummary({ totals }: { totals: ReturnType<typeof summarizeOrders> }) {
  const metrics = [
    ['Ventas brutas', totals.gross, totals.grossCount],
    ['Comisiones', totals.commission, totals.commissionCount],
    ['Flete del vendedor', totals.shipping, totals.shippingCount],
    ['Neto de ventas', totals.net, totals.included],
  ] as const;
  return <section aria-label="Resumen financiero">
    <dl className="meli-financial">{metrics.map(([label, value, count]) =>
      <div key={label}><dt>{label}</dt><dd>{totals.paid && !count ? 'Pendiente' : formatCurrency(value)}</dd>
        <small>{count} de {totals.paid} pagadas</small>
      </div>)}</dl>
    <p className="meli-note">Últimas 50 órdenes registradas · {totals.estimated} con cargos estimados · {totals.unsettled} sin conciliar.</p>
  </section>;
}
