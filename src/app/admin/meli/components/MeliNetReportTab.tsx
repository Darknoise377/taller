'use client';

import { useMemo, useState } from 'react';
import { Button, Card, Select } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { byPublication, inPeriod, periods, saleTime } from '@/lib/meli/analytics';
import { orderAmounts, summarizeOrders } from '@/lib/meli/orderAmounts';
import { normalizeListingType } from '@/lib/meli/priceModel';
import { readableName } from '@/lib/catalog/partName';
import { dayName } from '@/lib/panel/period';
import { formatCurrency } from '@/utils/formatCurrency';
import { download } from '../../ui/download';
import { Choice } from '../../ui/kit';
import type { ListingRow, MeliConfig, MeliOrderRow, MeliStatus } from '../types';
import FinancialSummary from './FinancialSummary';
import { soldNames } from './MeliSalesTab';
import MeliSettlements from './MeliSettlements';
import MeliTable from './MeliTable';
import { percent } from './MeliPerformance';
import { message } from './notify';

interface Props {
  days: number; now: number; setDays: (days: number) => void; listings: ListingRow[];
  orders: MeliOrderRow[];
  config: MeliConfig | null;
  loading?: boolean;
  status: MeliStatus | null;
}
type View = 'sales' | 'credits' | 'differences';

function reportRow(order: MeliOrderRow, config: MeliConfig | null, type: string) {
  const amounts = orderAmounts(order, config, type), time = saleTime(order), cost = order.purchaseCost ?? null, operating = order.operatingCost ?? null, { contribution, gross } = amounts;
  return {
    ...amounts, order, time, id: order.meliOrderId, cost, operating, product: soldNames(order.rawPayload),
    margin: contribution != null && gross ? contribution / gross : null,
    missing: cost == null ? 'Falta el costo' : operating == null ? 'Falta la preparación' : 'Falta lo que cobró Mercado Libre',
    date: Number.isFinite(time) ? new Date(time).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' }) : 'Sin fecha',
  };
}
type Row = ReturnType<typeof reportRow>;
const money = (value: number | null) => value == null ? '—' : formatCurrency(value);
/** Where an amount comes from, for the sheet. The screen only marks the ones that Mercado Libre did not say. */
const source = (value: number | null, estimated: boolean) => value == null ? 'Por saber' : estimated ? 'Calculado' : 'De Mercado Libre';
const amount = (value: number | null, estimated: boolean) => <div>{money(value)}{' '}{value != null && estimated && <small>Calculado</small>}</div>;

const columns: ColumnsType<Row> = [
  { title: 'Venta', key: 'id', width: 230, render: (_, row) => <div><strong className="font-semibold">{row.product}</strong>{' '}<small>{Number.isFinite(row.time) ? `${dayName(row.time)}, venta ${row.id}` : `Venta ${row.id}`}</small></div> },
  { title: 'Vendido', key: 'gross', dataIndex: 'gross', align: 'right', render: money },
  { title: 'Comisión', key: 'commission', align: 'right', render: (_, row) => amount(row.commission, row.estimatedCommission) },
  { title: 'Envío', key: 'shipping', align: 'right', render: (_, row) => row.pack ? <small>Va con otra venta</small> : amount(row.shipping, row.estimatedShipping) },
  { title: 'Recibes', key: 'net', align: 'right', render: (_, row) => <strong className="font-semibold">{money(row.net)}</strong> },
  { title: 'Te costó', key: 'cost', dataIndex: 'cost', align: 'right', render: money },
  { title: 'Preparación', key: 'operating', dataIndex: 'operating', align: 'right', render: money },
  { title: 'Ganancia', key: 'profit', align: 'right', render: (_, row) => row.contribution == null ? <small>{row.missing}</small> :
    <div><strong className={`font-semibold ${row.contribution < 0 ? 'mc-negative' : ''}`}>{formatCurrency(row.contribution)}</strong>{' '}{row.margin != null && <small>{percent(row.margin * 100)}</small>}</div> },
];

/** The same table and what each part left, in a sheet. */
async function sheets(rows: Row[], listings: ListingRow[]) {
  const totals = summarizeOrders(rows), { default: ExcelJS } = await import('exceljs'), workbook = new ExcelJS.Workbook(), sheet = workbook.addWorksheet('Ventas');
  const headers = ['Venta', 'Fecha', 'Qué se vendió', 'Vendido', 'Comisión', 'De dónde sale la comisión', 'Envío', 'De dónde sale el envío', 'Recibes', 'Te costó', 'Preparación', 'Ganancia', 'Ganancia sobre lo vendido', 'De dónde sale lo que recibes'];
  sheet.addRow(headers);
  for (const row of rows) {
    sheet.addRow([row.id, row.date, row.product, row.gross, row.commission, source(row.commission, row.estimatedCommission), row.shipping, row.pack ? 'Va con otra venta' : source(row.shipping, row.estimatedShipping),
      row.net, row.cost, row.operating, row.contribution, row.margin, source(row.net, row.estimatedCommission || row.estimatedShipping)]);
  }
  const whole = (field: 'cost' | 'contribution' | 'operating') => rows.every((row) => row[field] != null) ? rows.reduce((sum, row) => sum + row[field]!, 0) : null, profit = whole('contribution');
  sheet.addRow(['TOTAL', null, null, totals.grossCount ? totals.gross : null, totals.commissionCount ? totals.commission : null, null, totals.shippingCount ? totals.shipping : null, null,
    totals.included ? totals.net : null, whole('cost'), whole('operating'), profit, totals.gross && profit != null ? profit / totals.gross : null, `De ${totals.included} de ${totals.paid} ventas`]).font = { bold: true };
  const items = workbook.addWorksheet('Por repuesto');
  items.addRow(['Publicación', 'Repuesto', 'Unidades', 'Ventas', 'Vendido', 'Ventas con todos sus costos', 'Vendido en esas ventas', 'Ganancia', 'Ganancia sobre lo vendido']);
  for (const group of byPublication(rows, listings)) {
    items.addRow([group.id === 'mixed' ? 'Varias' : group.id, readableName(group.title), group.units, group.paid, group.grossCount ? group.gross : null, group.covered, group.grossCovered, group.contribution, group.margin == null ? null : group.margin / 100]);
  }
  const PESOS = '"$"#,##0', SHARE = '0.0%';
  for (const [page, widths, pesos, share] of [[sheet, [20, 14, 48, 16, 16, 24, 16, 24, 16, 16, 16, 16, 24, 26], 'DEGIJKL', 'M'], [items, [22, 48, 13, 12, 18, 26, 24, 18, 24], 'EGH', 'I']] as const) {
    widths.forEach((width, index) => { page.getColumn(index + 1).width = width; });
    for (const column of pesos) page.getColumn(column).numFmt = PESOS;
    page.getColumn(share).numFmt = SHARE;
    page.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    page.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A2A66' } };
    page.views = [{ state: 'frozen', ySplit: 1 }];
    page.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: widths.length } };
  }
  return workbook.xlsx.writeBuffer();
}

export default function MeliNetReportTab({ orders, config, loading, days, now, setDays, listings }: Props) {
  const [view, setView] = useState<View>('sales'), [focusId, focusOrder] = useState<string>(), [releases, showReleases] = useState(false);
  const [chosenType, chooseType] = useState<string>(), [exporting, setExporting] = useState(false);
  const type = chosenType ?? normalizeListingType(config?.defaultListingType ?? 'gold_special');
  const rows = useMemo(() => orders.filter((order) => inPeriod(order, days, now)).map((order) => reportRow(order, config, type)).filter((row) => row.paid), [orders, config, type, days, now]);
  const totals = useMemo(() => summarizeOrders(rows), [rows]);
  function navigate(next: View, id?: string) {
    showReleases(false);
    focusOrder(id);
    setView(next);
  }
  async function save() {
    setExporting(true);
    try { download(`ventas-mercado-libre-${new Date(now - 5 * 3_600_000).toISOString().slice(0, 10)}.xlsx`, await sheets(rows, listings)); }
    catch { message.error('No se pudo preparar el Excel. Intenta otra vez.'); }
    finally { setExporting(false); }
  }

  return <div className="space-y-5">
    <div className="mc-heading ms-report">
      <Choice label="Qué ver del reporte" value={view} onChange={(next) => navigate(next)}
        options={[{ value: 'sales', label: 'Venta por venta' }, { value: 'credits', label: 'Lo que te pagaron' }, { value: 'differences', label: 'Diferencias' }]} />
      {!releases && <Select aria-label="Fechas del reporte" options={periods} value={days} onChange={setDays} />}
    </div>
    {view !== 'sales' ? <MeliSettlements differences={view === 'differences'} focusId={focusId} navigate={navigate} days={days} config={config} releases={releases} showReleases={showReleases} /> : <>
      <FinancialSummary totals={totals} />
      <Card title="Venta por venta" extra={<Button icon={<DownloadOutlined />} disabled={!rows.length || loading} loading={exporting} onClick={save}>Descargar en Excel</Button>}>
        <p className="meli-note">Ventas pagadas y sin reembolso. Recibes lo vendido menos la comisión y el envío. La ganancia quita también lo que te costó y la preparación, como la bolsa o la caja.</p>
        {rows.some((row) => row.estimatedCommission) && <div className="meli-report-options">
          <label>Si falta la comisión, calcularla como <Select aria-label="Si falta la comisión, calcularla como" value={type} onChange={chooseType}
            options={[{ value: 'gold_special', label: 'Clásica, 16,5 %' }, { value: 'gold_pro', label: 'Premium, 18,5 %' }, { value: 'free', label: 'Gratuita, 0 %' }]} /></label>
        </div>}
        <MeliTable<Row> dataSource={rows} columns={columns} primaryFields={['gross', 'net', 'profit']} rowKey="id" size="small"
          loading={loading} scroll={{ x: 960 }} pagination={{ defaultPageSize: 10, showSizeChanger: true }}
          locale={{ emptyText: 'No hay ventas pagadas en estas fechas.' }} />
      </Card>
    </>}
  </div>;
}
