'use client';

import { useMemo, useState } from 'react';
import { Button, Card, Select, Tag, message } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { formatCurrency } from '@/utils/formatCurrency';
import { orderAmounts, summarizeOrders } from '@/lib/meli/orderAmounts';
import { normalizeListingType } from '@/lib/meli/priceModel';
import { byPublication, inPeriod, periods, saleTime } from '@/lib/meli/analytics';
import type { ListingRow, MeliConfig, MeliOrderRow, MeliStatus } from '../types';
import MeliSettlements from './MeliSettlements';
import FinancialSummary from './FinancialSummary';
import MeliTable from './MeliTable';
import { formatOrderProducts } from './MeliSalesTab';

interface Props {
  days: number; now: number; setDays: (days: number) => void; listings: ListingRow[];
  orders: MeliOrderRow[];
  config: MeliConfig | null;
  loading?: boolean;
  status: MeliStatus | null;
}

function reportRow(order: MeliOrderRow, config: MeliConfig | null, type: string) {
  const amounts = orderAmounts(order, config, type);
  const base = order.purchaseCost;
  const difference = amounts.contribution;
  const margin = difference != null && amounts.gross ? difference / amounts.gross : null;
  return { ...amounts, order, time: saleTime(order), id: order.meliOrderId, operating: order.operatingCost ?? null, base, difference, margin,
    product: formatOrderProducts(order.rawPayload),
    date: !Number.isFinite(saleTime(order)) ? 'Sin fecha' : new Date(saleTime(order)).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' }) };
}
type Row = ReturnType<typeof reportRow>;
const money = (value: number | null) => value == null ? 'Por confirmar' : formatCurrency(value);
const source = (value: number | null, estimated: boolean) => value == null ? 'Por confirmar' : estimated ? 'Estimado' : 'Reportado';

const columns: ColumnsType<Row> = [
  { title: 'Orden', key: 'id', width: 200, render: (_, row) => <div><strong>#{row.id}</strong><p className="meli-note">{row.product}</p></div> },
  { title: 'Fecha', key: 'date', dataIndex: 'date', width: 104 },
  { title: 'Bruto', key: 'gross', dataIndex: 'gross', align: 'right', render: money },
  { title: 'Comisión', key: 'commission', align: 'right', render: (_, r) => <div>{money(r.commission)}<small>{source(r.commission, r.estimatedCommission)}</small></div> },
  { title: 'Flete', key: 'shipping', align: 'right', render: (_, r) => <div>{money(r.shipping)}<small>{r.pack ? 'Envío agrupado' : source(r.shipping, r.estimatedShipping)}</small></div> },
  { title: 'Neto', key: 'net', align: 'right', render: (_, r) => <div><strong>{money(r.net)}</strong>{r.net != null && (r.estimatedCommission || r.estimatedShipping) && <small>Estimado</small>}</div> },
  { title: 'Compra', key: 'base', dataIndex: 'base', align: 'right', render: money },
  { title: 'Preparación', key: 'operating', dataIndex: 'operating', align: 'right', render: money },
  { title: 'Contribución', key: 'difference', align: 'right', render: (_, r) => r.difference == null ? 'Sin referencia' :
    <div>{formatCurrency(r.difference)}{r.margin != null && <small>{(r.margin * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })}%</small>}</div> },
];

export default function MeliNetReportTab({ orders, config, loading, days, now, setDays, listings }: Props) {
  const [reportView,setReportView]=useState<'sales'|'credits'|'differences'>('sales');
  const [focusId,focusOrder]=useState<string>();
  function navigate(view:'sales'|'credits'|'differences',id?:string) {
    showReleases(false);
    focusOrder(id);
    setReportView(view);
  }
  const [releases,showReleases]=useState(false);
  const [fallbackType, setFallbackType] = useState<string>();
  const [exporting, setExporting] = useState(false);
  const type = fallbackType ?? normalizeListingType(config?.defaultListingType ?? 'gold_special');
  const rows = useMemo(() => orders.filter(order => inPeriod(order, days, now))
    .map(order => reportRow(order, config, type)).filter(r => r.paid), [orders, config, type, days, now]);
  const totals = useMemo(() => summarizeOrders(rows), [rows]);

  async function exportReport() {
    setExporting(true);
    try {
      const { default: ExcelJS } = await import('exceljs');
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Neto de ventas');
      const headers = ['Orden', 'Fecha de venta', 'Productos', 'Bruto', 'Comisión', 'Origen comisión', 'Flete', 'Origen flete',
        'Neto de venta', 'Costo de compra', 'Preparación', 'Contribución', 'Margen sobre venta', 'Origen neto'];
      sheet.addRow(headers);
      for (const r of rows) {
        sheet.addRow([r.id, r.date, r.product, r.gross, r.commission, source(r.commission, r.estimatedCommission),
          r.shipping, r.pack ? 'Envío agrupado' : source(r.shipping, r.estimatedShipping), r.net, r.base,
          r.operating, r.difference, r.margin,
          r.net == null ? 'Por confirmar' : r.estimatedCommission || r.estimatedShipping ? 'Estimado' : 'Reportado']);
      }
      const sumIfComplete = (field: 'base' | 'difference' | 'operating') => rows.every(r => r[field] != null)
        ? rows.reduce((sum, r) => sum + r[field]!, 0) : null;
      const base = sumIfComplete('base'), difference = sumIfComplete('difference');
      const totalRow = sheet.addRow(['TOTAL', null, null, totals.grossCount ? totals.gross : null,
        totals.commissionCount ? totals.commission : null, null, totals.shippingCount ? totals.shipping : null, null,
        totals.included ? totals.net : null, base, sumIfComplete("operating"),
        difference, totals.gross && difference != null ? difference / totals.gross : null, totals.included + ' de ' + totals.paid + ' con neto']);
      totalRow.font = { bold: true };
      headers.forEach((label, index) => { sheet.getColumn(index + 1).width = index === 2 ? 48 : Math.max(label.length + 4, 18); });
      for (const column of ['D', 'E', 'G', 'I', 'J', 'K', 'L']) sheet.getColumn(column).numFmt = '"$"#,##0';
      sheet.getColumn('M').numFmt = '0.0%';
      sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF183555' } };
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
      sheet.autoFilter = 'A1:N1';
      const items = workbook.addWorksheet('Por publicación');
      items.addRow(['Publicación', 'Nombre', 'Unidades', 'Órdenes', 'Ventas', 'Con costos completos',
        'Ventas con costos completos', 'Contribución confirmada', 'Margen ponderado']);
      for (const group of byPublication(rows,listings)) {
        items.addRow([group.id === 'mixed' ? 'Mixta' : group.id, group.title, group.units, group.paid,
          group.grossCount ? group.gross : null, group.covered, group.grossCovered, group.contribution,
          group.margin == null ? null : group.margin / 100]);
      }
      items.getRow(1).font = sheet.getRow(1).font;
      items.getRow(1).fill = sheet.getRow(1).fill;
      items.views = [{state:'frozen',ySplit:1}];
      items.autoFilter = 'A1:I1';
      [22,48,13,12,18,24,30,30,23].forEach((width,i)=>{items.getColumn(i+1).width=width;});
      for (const column of ['E','G','H']) items.getColumn(column).numFmt = '"$"#,##0';
      items.getColumn('I').numFmt = '0.0%';
      const url = URL.createObjectURL(new Blob([await workbook.xlsx.writeBuffer()], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'reporte_meli_' + (days ? days + 'd' : 'historial') + '_' + new Date(now - 5*3600000).toISOString().slice(0, 10) + '.xlsx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      message.error('No se pudo exportar el reporte.');
    } finally {
      setExporting(false);
    }
  }

  return <div className="space-y-5">
    <div className="mc-heading ms-report">
      <div className="md-switch" role="group" aria-label="Vista del reporte">
        <button type="button" aria-pressed={reportView==='sales'} onClick={()=>navigate('sales')}>Ventas</button>
        <button type="button" aria-pressed={reportView==='credits'} onClick={()=>navigate('credits')}>Cobros</button>
        <button type="button" aria-pressed={reportView==='differences'} onClick={()=>navigate('differences')}>Diferencias</button>
      </div>
      {!releases && <Select aria-label="Período del reporte" options={periods} value={days} onChange={setDays} />}
    </div>
    {reportView!=='sales'?<MeliSettlements differences={reportView==='differences'} focusId={focusId} navigate={navigate} days={days} config={config} releases={releases} showReleases={showReleases}/>:<>
    <FinancialSummary totals={totals} />
    <Card title="Neto por orden" extra={<Button icon={<DownloadOutlined />} disabled={!rows.length || loading} loading={exporting} onClick={exportReport}>Exportar Excel</Button>}>
      <div className="meli-report-options">
        <label>Comisión de respaldo <Select aria-label="Comisión de respaldo" value={type} onChange={setFallbackType}
          options={[{ value: 'gold_special', label: 'Clásica · 16,5 %' }, { value: 'gold_pro', label: 'Premium · 18,5 %' }, { value: 'free', label: 'Gratuita · 0 %' }]} /></label>
        <Tag>Pesos colombianos</Tag>
      </div>
      <p className="meli-note">Incluye órdenes pagadas sin reembolso. El neto descuenta comisión y flete. La contribución descuenta además la compra y la preparación registradas al vender. Los envíos compartidos verificados se distribuyen por valor vendido. Los cargos pendientes o estimados dejan la contribución sin confirmar.</p>
      <MeliTable<Row> dataSource={rows} columns={columns} primaryFields={['gross', 'net']} rowKey="id" size="small"
        loading={loading} scroll={{ x: 1060 }} pagination={{ defaultPageSize: 10, showSizeChanger: true }}
        locale={{ emptyText: 'No hay órdenes pagadas sin reembolso en la selección.' }} />
    </Card>
    </>}
  </div>;
}
