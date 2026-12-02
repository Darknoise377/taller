'use client';

import { useMemo, useState } from 'react';
import { Button, Card, Select, Tag, message } from 'antd';
import { DownloadOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import { formatCurrency } from '@/utils/formatCurrency';
import { orderAmounts, summarizeOrders } from '@/lib/meli/orderAmounts';
import { normalizeListingType } from '@/lib/meli/priceModel';
import type { MeliConfig, MeliOrderRow, MeliStatus } from '../types';
import FinancialSummary from './FinancialSummary';
import MeliTable from './MeliTable';
import { formatOrderProducts } from './MeliSalesTab';

interface Props {
  orders: MeliOrderRow[];
  config: MeliConfig | null;
  loading?: boolean;
  status: MeliStatus | null;
}

function reportRow(order: MeliOrderRow, config: MeliConfig | null, type: string) {
  const amounts = orderAmounts(order, config, type);
  const base = order.basePrice;
  const difference = amounts.net != null && base != null && config
    ? amounts.net - config.fixedCostCOP - base : null;
  const margin = difference != null && base != null && base > 0 ? difference / base : null;
  return { ...amounts, id: order.meliOrderId, base, difference, margin,
    product: formatOrderProducts(order.rawPayload),
    date: new Date(order.rawPayload?.date_created ?? order.createdAt).toLocaleDateString('es-CO', { timeZone: 'America/Bogota' }) };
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
  { title: 'Base de catálogo', key: 'base', dataIndex: 'base', align: 'right', render: money },
  { title: 'Sobre la base', key: 'difference', align: 'right', render: (_, r) => r.difference == null ? 'Sin referencia' :
    <div>{formatCurrency(r.difference)}{r.margin != null && <small>{(r.margin * 100).toLocaleString('es-CO', { maximumFractionDigits: 1 })}%</small>}</div> },
];

export default function MeliNetReportTab({ orders, config, loading }: Props) {
  const [fallbackType, setFallbackType] = useState<string>();
  const [exporting, setExporting] = useState(false);
  const type = fallbackType ?? normalizeListingType(config?.defaultListingType ?? 'gold_special');
  const rows = useMemo(() => orders.map(order => reportRow(order, config, type)).filter(r => r.paid), [orders, config, type]);
  const totals = useMemo(() => summarizeOrders(rows), [rows]);

  async function exportReport() {
    setExporting(true);
    try {
      const { default: ExcelJS } = await import('exceljs');
      const workbook = new ExcelJS.Workbook();
      const sheet = workbook.addWorksheet('Neto de ventas');
      const headers = ['Orden', 'Fecha de venta', 'Productos', 'Bruto', 'Comisión', 'Origen comisión', 'Flete', 'Origen flete',
        'Neto de venta', 'Base de catálogo actual', 'Costo operativo estimado', 'Sobre la base', 'Variación sobre base', 'Origen neto'];
      sheet.addRow(headers);
      for (const r of rows) {
        sheet.addRow([r.id, r.date, r.product, r.gross, r.commission, source(r.commission, r.estimatedCommission),
          r.shipping, r.pack ? 'Envío agrupado' : source(r.shipping, r.estimatedShipping), r.net, r.base,
          config?.fixedCostCOP ?? null, r.difference, r.margin,
          r.net == null ? 'Por confirmar' : r.estimatedCommission || r.estimatedShipping ? 'Estimado' : 'Reportado']);
      }
      const sumIfComplete = (field: 'base' | 'difference') => rows.every(r => r[field] != null)
        ? rows.reduce((sum, r) => sum + r[field]!, 0) : null;
      const base = sumIfComplete('base'), difference = sumIfComplete('difference');
      const totalRow = sheet.addRow(['TOTAL', null, null, totals.grossCount ? totals.gross : null,
        totals.commissionCount ? totals.commission : null, null, totals.shippingCount ? totals.shipping : null, null,
        totals.included ? totals.net : null, base, config ? config.fixedCostCOP * rows.length : null,
        difference, base && difference != null ? difference / base : null, totals.included + ' de ' + totals.paid + ' con neto']);
      totalRow.font = { bold: true };
      headers.forEach((label, index) => { sheet.getColumn(index + 1).width = index === 2 ? 48 : Math.max(label.length + 4, 18); });
      for (const column of ['D', 'E', 'G', 'I', 'J', 'K', 'L']) sheet.getColumn(column).numFmt = '"$"#,##0';
      sheet.getColumn('M').numFmt = '0.0%';
      sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF183555' } };
      sheet.views = [{ state: 'frozen', ySplit: 1 }];
      sheet.autoFilter = 'A1:N1';
      const url = URL.createObjectURL(new Blob([await workbook.xlsx.writeBuffer()], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      }));
      const link = document.createElement('a');
      link.href = url;
      link.download = 'reporte_neto_meli_' + new Date().toISOString().slice(0, 10) + '.xlsx';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      message.error('No se pudo exportar el reporte.');
    } finally {
      setExporting(false);
    }
  }

  return <div className="space-y-5">
    <FinancialSummary totals={totals} />
    <Card title="Neto por orden" extra={<Button icon={<DownloadOutlined />} disabled={!rows.length || loading} loading={exporting} onClick={exportReport}>Exportar Excel</Button>}>
      <div className="meli-report-options">
        <label>Comisión de respaldo <Select aria-label="Comisión de respaldo" value={type} onChange={setFallbackType}
          options={[{ value: 'gold_special', label: 'Clásica · 16,5 %' }, { value: 'gold_pro', label: 'Premium · 18,5 %' }, { value: 'free', label: 'Gratuita · 0 %' }]} /></label>
        <Tag>Pesos colombianos</Tag>
      </div>
      <p className="meli-note">Incluye órdenes pagadas sin reembolso. El neto descuenta comisión y flete. La comparación con el catálogo usa sus precios actuales y descuenta el costo operativo configurado.</p>
      <MeliTable<Row> dataSource={rows} columns={columns} primaryFields={['gross', 'net']} rowKey="id" size="small"
        loading={loading} scroll={{ x: 1060 }} pagination={{ defaultPageSize: 10, showSizeChanger: true }}
        locale={{ emptyText: 'No hay órdenes pagadas sin reembolso en la selección.' }} />
    </Card>
  </div>;
}
