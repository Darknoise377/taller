import { readableName } from '@/lib/catalog/partName';
import { deliveryDate, deliveryStatus, pending } from '@/lib/meli/inbound';
import type { StockSummary } from '@/lib/meli/stockHistory';
import { averageSources, portfolio, type Goals } from '@/lib/meli/portfolio';
import { gradeNames, signalNames, type Plan, type PlanSettings } from '@/lib/meli/planning';

type Cell = string | number | null | undefined;
const day = (time: number) => new Date(time - 5 * 3600000).toISOString().slice(0, 10);
const MONEY = '"$"#,##0;[Red]-"$"#,##0', PERCENT = '0.0%', DECIMAL = '0.0';
const URGENCY = ['', 'Primero', 'Después', 'Cuando puedas'];

export async function planBook(plan: Plan, settings: PlanSettings, goals: Goals, averages: Record<string, number>, inventory: Map<string, StockSummary>) {
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  /** Every column says its title, its width and, when it is not plain text, how its numbers are written. */
  function table(name: string, columns: [title: string, width: number, format?: string][], rows: Cell[][]) {
    const sheet = book.addWorksheet(name);
    sheet.addRow(columns.map(([title]) => title));
    sheet.addRows(rows);
    sheet.views = [{ state: 'frozen', ySplit: 1 }];
    sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
    columns.forEach(([, width, format], i) => { const column = sheet.getColumn(i + 1); column.width = width; if (format) column.numFmt = format; });
    sheet.eachRow((row, n) => {
      row.alignment = { vertical: 'middle', wrapText: true };
      if (n > 1 && n % 2 === 0) row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF3F6FB' } };
    });
    const head = sheet.getRow(1);
    head.height = 32;
    head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0A2A66' } };
    return sheet;
  }

  const facts: [name: string, value: Cell, meaning: string, format?: string][] = [
    ['Desde', day(plan.window.start), 'El primer día que se cuenta.'],
    ['Hasta', day(plan.window.end - 1), 'El último día completo. El de hoy no se cuenta.'],
    ['Tarda en llegar', settings.lead, 'Días desde que pides hasta que llega.'],
    ['Reserva por si acaso', settings.reserve, 'Días de más que quieres tener guardados.'],
    ['Comprar para otros', settings.cycle, 'Días que debe durar lo que compres.'],
    ['Ventas', plan.orderCount, 'Las pagadas en Mercado Libre, sin las que se devolvieron.'],
    ['Vendido', plan.gross + plan.excludedGross, 'Lo que pagaron los compradores por los repuestos.', MONEY],
    ['Vendido sin repartir', plan.excludedGross, 'Los precios de esas ventas no suman su total, y no se sabe cuánto fue de cada repuesto.', MONEY],
    ['Ventas sin valor', plan.unknownGross, 'Mercado Libre no dijo cuánto valieron.'],
    ['Ventas sin fecha', plan.undated, 'No se cuentan.'],
    ['Ventas aproximadas', plan.inferred, 'No quedó guardado qué salió, y se usó lo que la publicación trae hoy.'],
    ['Ventas sin repuesto claro', plan.missingMovements, 'No se sabe qué repuestos salieron.'],
    ['Unidades por comprar', plan.units, 'Ya sin contar lo que viene en camino y llega a tiempo.'],
    ['Te cuesta', plan.amount, 'Solo suma los repuestos con costo guardado.', MONEY],
    ['Repuestos sin costo', plan.missingCost, 'Sus unidades sí están en la lista de compras.'],
  ];
  const summary = table('Resumen', [['Dato', 32], ['Valor', 20], ['Qué quiere decir', 78]], [
    ...facts.map(([name, value, meaning]) => [name, value, meaning]),
    ['Los pedidos', null, 'Salen los que vienen en camino y los 30 últimos que terminaron. Mira los atrasados antes de volver a comprar.'],
    ['Las unidades por día', null, 'Se anotan una vez por hora. Un día que no sale es un día que no se anotó.'],
    ['El promedio de unidades', null, 'Sale solo cuando están anotadas todas las horas. El que escribes tú se guarda en ese navegador.'],
  ]);
  facts.forEach(([, , , format], i) => { if (format) summary.getCell(`B${i + 2}`).numFmt = format; });

  table('Qué comprar', [['Repuesto', 42], ['Referencia', 20], ['Vendidas', 12], ['Vendidas aproximadas', 14], ['Te quedan', 12], ['Te alcanza para (días)', 15, DECIMAL], ['Comprar cuando queden', 16],
    ['Quedar con', 12], ['Comprar', 12], ['Costo de cada una', 17, MONEY], ['Te cuesta', 17, MONEY], ['Harían falta sin los pedidos', 18], ['Llegan a tiempo', 14], ['De un pedido atrasado', 16], ['Llegan tarde', 14], ['Faltarían mientras llegan', 18]],
    plan.stock.map((r) => [readableName(r.name), r.sku, r.units, r.estimated, r.stock, r.coverage, r.trigger, r.target, r.buy,
      r.cost != null && r.cost > 0 ? r.cost : null, r.amount, r.grossBuy, r.inbound, r.delayed, r.later, r.gap]));

  table('Más vendido', [['Grupo', 25], ['Repuesto', 45], ['Publicación', 20], ['Unidades', 12], ['Unidades en los días de antes', 18], ['Vendido', 17, MONEY], ['De todo lo vendido', 14, PERCENT], ['Sumando los de arriba', 15, PERCENT],
    ['Ventas', 10], ['Ventas con costos', 14], ['Ganancia', 17, MONEY], ['Ganancia sobre lo vendido', 17, PERCENT], ['Ventas sin repartir', 14]],
    plan.ranking.map((r) => [gradeNames[r.grade], readableName(r.name), r.itemId, r.units, r.prior, r.gross, r.share / 100, r.cumulative / 100,
      r.orders, r.confirmed, r.confirmed ? r.contribution : null, r.covered ? r.contribution / r.covered : null, r.unassigned]));

  table('Avisos', [['Cuándo', 15], ['Tema', 20], ['Repuesto', 42], ['Qué pasa', 56], ['Qué hacer', 56], ['Publicación', 20], ['Venta', 22]],
    plan.signals.map((s) => [URGENCY[s.priority], signalNames[s.kind], readableName(s.title), s.reason, s.action, s.itemId, s.order]));

  const rotation = goals.mode === 'rotation';
  table('Qué deja más', [['Repuesto', 42], ['Publicación', 20], ['Grupo', 26], ['Qué hacer', 56], ['Unidades', 12], ['Unidades al mes', 12, DECIMAL], ['Sueles tener', 13, DECIMAL], ['Veces que rotó', 12, DECIMAL], ['Ganancia', 17, MONEY],
    ['Ganancia sobre lo vendido', 17, PERCENT], ['Ganancia mínima que buscas', 17, PERCENT], [rotation ? 'Rotación mínima que buscas' : 'Unidades al mes que buscas', 18, DECIMAL], ['De dónde sale el promedio', 26],
    ['Horas anotadas', 13], ['Horas de esos días', 13], ['Horas agotado', 13], ['Días completos', 13], ['Cambió lo que trae', 14]],
    portfolio(plan, settings.days, goals, averages, inventory).map((r) => [readableName(r.name), r.itemId, r.label, r.action, r.units, r.pace, r.average, r.rotation, r.margin == null ? null : r.contribution,
      r.margin == null ? null : r.margin / 100, goals.margin / 100, rotation ? goals.turns : goals.pace, averageSources[r.source],
      r.history?.observed ?? 0, settings.days * 24, r.history?.zeros, r.history?.completeDays ?? 0, r.history && (r.history.changed ? 'Sí' : 'No')]));

  table('Unidades por día', [['Repuesto', 42], ['Publicación', 20], ['Día', 14], ['Horas anotadas, de 24', 14], ['Unidades en promedio', 14, DECIMAL], ['La menor', 11], ['La mayor', 11], ['Horas agotado', 13], ['Día completo', 13]],
    plan.ranking.flatMap((r) => {
      const stats = inventory.get(r.itemId);
      if (!stats) return [[readableName(r.name), r.itemId, null, 0, null, null, null, null, 'Sin anotar']];
      return stats.days.map((d) => [readableName(r.name), r.itemId, day(d.day), d.count, d.sum / d.count, d.min, d.max, d.zeros, d.count === 24 ? 'Sí' : 'No']);
    }));

  const today = deliveryDate(plan.window.end);
  table('Pedidos', [['Proveedor', 25], ['Pedido', 22], ['Llega el', 14], ['Cómo va', 18], ['Repuesto', 42], ['Referencia', 20], ['Pediste', 11], ['Llegaron', 11], ['Faltan', 11], ['Canceladas', 12], ['Costo de cada una', 17, MONEY], ['Costo de lo que falta', 17, MONEY]],
    plan.inboundOrders.flatMap((order) => order.items.map((item) => {
      const missing = pending(order, item);
      return [order.supplier, order.reference, order.expected, deliveryStatus(order, today), readableName(item.name), item.sku, item.ordered, item.received, missing,
        item.ordered - item.received - missing, item.unitCost, missing === 0 ? 0 : item.unitCost == null ? null : missing * item.unitCost];
    })));
  return book;
}

export async function exportPlan(plan: Plan, settings: PlanSettings, goals: Goals, averages: Record<string, number>, inventory: Map<string, StockSummary>) {
  const book = await planBook(plan, settings, goals, averages, inventory);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  link.download = `plan-mercado-libre_${day(plan.window.end - 1)}_${settings.days}-dias.xlsx`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
