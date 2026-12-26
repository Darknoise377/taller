import type { summarizeOrders } from '@/lib/meli/orderAmounts';
import { formatCurrency } from '@/utils/formatCurrency';
import { plural } from '../../ui/charts';

export default function FinancialSummary({ totals }: { totals: ReturnType<typeof summarizeOrders> }) {
  const { paid, estimated, unsettled } = totals, sales = (count: number) => plural(count, 'venta', 'ventas');
  const metrics = [
    ['Vendido', totals.gross, totals.grossCount],
    ['Comisión', totals.commission, totals.commissionCount],
    ['Envíos que pagaste', totals.shipping, totals.shippingCount],
    ['Recibes', totals.net, totals.included],
  ] as const;
  return <section aria-label="Lo que dejan estas ventas">
    <dl className="meli-financial">{metrics.map(([label, value, count], index) =>
      <div key={label}><dt>{label}</dt><dd>{paid && !count ? 'Por saber' : formatCurrency(value)}</dd>
        <small>{count !== paid ? `De ${count} de ${sales(paid)}` : index && totals.gross ? `${(value / totals.gross * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })} % de lo vendido` : plural(paid, 'venta pagada', 'ventas pagadas')}</small>
      </div>)}</dl>
    {estimated + unsettled > 0 && <p className="meli-note">
      {estimated > 0 && `En ${sales(estimated)} lo que cobró Mercado Libre es un cálculo. `}
      {unsettled > 0 && `De ${sales(unsettled)} todavía no se sabe cuánto cobró.`}</p>}
  </section>;
}
