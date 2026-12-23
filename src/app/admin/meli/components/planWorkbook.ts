import { deliveryDate, deliveryStatus, pending } from '@/lib/meli/inbound';
import type { StockSummary } from '@/lib/meli/stockHistory';
import { portfolio, type Goals } from '@/lib/meli/portfolio';
import type { Plan, PlanSettings } from '@/lib/meli/planning';

const day = (time:number) => new Date(time-5*3600000).toISOString().slice(0,10);

export async function exportPlan(plan:Plan, settings:PlanSettings, goals:Goals, averages:Record<string,number>, inventory:Map<string,StockSummary>) {
  const {default:ExcelJS} = await import('exceljs');
  const book = new ExcelJS.Workbook();
  function table(name:string, headers:string[], widths:number[], rows:(string|number|null)[][]) {
    const sheet = book.addWorksheet(name);
    sheet.addRow(headers);
    sheet.addRows(rows);
    sheet.views = [{state:'frozen',ySplit:1}];
    sheet.autoFilter = {from:{row:1,column:1},to:{row:1,column:headers.length}};
    widths.forEach((width,i)=>{sheet.getColumn(i+1).width=width;});
    sheet.getRow(1).height=24;
    sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};
    sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF15354C'}};
    sheet.eachRow((row,n)=>{
      row.alignment={vertical:'middle',wrapText:true};
      if (n>1 && n%2===0) row.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF1F7F7'}};
    });
    return sheet;
  }
  const money = '"$"#,##0;[Red]("$"#,##0)';
  const summary = table('Resumen',['Indicador','Valor','Criterio'],[36,23,74],[
    ['Desde',day(plan.window.start),'Días completos en Bogotá. El día en curso queda fuera.'],
    ['Hasta',day(plan.window.end-1),'Solo órdenes importadas, pagadas y sin reembolso.'],
    ['Plazo de entrega',settings.lead,'Días desde el pedido al proveedor.'],
    ['Reserva',settings.reserve,'Días de seguridad incluidos en el punto de pedido.'],
    ['Ciclo de compra',settings.cycle,'Días adicionales a cubrir al reponer.'],
    ['Órdenes del período',plan.orderCount,'La demanda corresponde solo al canal MeLi.'],
    ['Ventas asignadas al ABC',plan.gross,'A hasta cruzar el 80 %, B hasta cruzar el 95 %, C el resto. Los empates se agrupan.'],
    ['Ventas sin asignar',plan.excludedGross,'Importes que no se pueden conciliar con las líneas.'],
    ['Órdenes sin valor',plan.unknownGross,'No se asignan importes desconocidos.'],
    ['Órdenes sin fecha',plan.undated,'Excluidas del período.'],
    ['Órdenes con composición estimada',plan.inferred,'Se usó el vínculo actual al faltar la composición original.'],
    ['Órdenes sin composición',plan.missingMovements,'No se incluyeron en la demanda de piezas.'],
    ['Unidades sugeridas',plan.units,'Cantidad neta tras descontar entregas previstas dentro del plazo.'],
    ['Presupuesto conocido (COP)',plan.amount,'Incluye solo las referencias con costo conocido.'],
    ['Referencias por costear',plan.missingCost,'Sus cantidades sí están incluidas en las unidades sugeridas.'],
  ]);
  for (const i of [8,9,15]) summary.getCell('B'+i).numFmt=money;
  const buys = table('Reposición',['SKU','Repuesto','Consumo','Unidades estimadas','Stock','Días de cobertura','Punto de pedido','Stock objetivo','Pedir neto','Costo unitario','Importe COP','Necesidad bruta','En plazo','Atrasadas','Posteriores','Faltante antes de entrega'],
    [21,42,14,22,12,21,20,18,15,20,20,21,16,16,16,28],plan.stock.map(r=>[r.sku,r.name,r.units,r.estimated,r.stock,r.coverage,r.trigger,r.target,r.buy,
      r.cost!=null && r.cost>0 ? r.cost:null,r.amount,r.grossBuy,r.inbound,r.delayed,r.later,r.gap]));
  buys.getColumn('F').numFmt='0.0';
  for (const col of ['J','K']) buys.getColumn(col).numFmt=money;
  const abc = table('ABC',['Clase','Publicación','Nombre','Unidades','Período anterior','Ventas COP','Participación','Acumulado','Órdenes','Con costos individuales','Contribución COP','Margen','Sin asignar'],
    [11,21,45,14,19,20,17,16,13,25,23,14,14],plan.ranking.map(r=>[r.grade,r.itemId,r.name,r.units,r.prior,r.gross,r.share/100,r.cumulative/100,
      r.orders,r.confirmed,r.confirmed?r.contribution:null,r.covered?r.contribution/r.covered:null,r.unassigned]));
  for(const col of ['F','K']) abc.getColumn(col).numFmt=money;
  for(const col of ['G','H','L']) abc.getColumn(col).numFmt='0.0%';
  table('Oportunidades',['Prioridad','Grupo','Publicación','Orden','Referencia','Señal','Acción sugerida'],[13,19,20,23,38,52,55],
    plan.signals.map(s=>[s.priority,s.kind,s.itemId??null,s.order??null,s.title,s.reason,s.action]));
  const rotation = goals.mode==='rotation';
  const mix = table('Rentabilidad',['Publicación','Nombre','Unidades','Uds. por 30 días','Inventario promedio','Rotación del período','Contribución COP','Margen','Grupo','Acción','Margen mínimo',rotation?'Rotación mínima':'Uds. mínimas por 30 días',
    'Fuente del promedio','Horas con lectura','Horas previstas','Lecturas sin stock','Días completos','Cambio de composición'],
    [21,40,14,20,24,24,22,16,24,55,20,26,24,21,21,22,20,26],portfolio(plan,settings.days,goals,averages,inventory).map(r=>[
      r.itemId,r.name,r.units,r.pace,r.average,r.rotation,r.margin==null?null:r.contribution,r.margin==null?null:r.margin/100,
      r.label,r.action,goals.margin/100,rotation?goals.turns:goals.pace,r.source,r.history?.observed??0,
      settings.days*24,r.history?.zeros??null,r.history?.completeDays??0,r.history?(r.history.changed?'Sí':'No'):null]));
  for (const col of ['D','E','F']) mix.getColumn(col).numFmt='0.00';
  for (const col of ['H','K']) mix.getColumn(col).numFmt='0.0%';
  mix.getColumn('G').numFmt=money;
  const log = table('Inventario',['Publicación','Nombre','Fecha Bogotá','Lecturas de 24','Media observada','Mínimo','Máximo','Lecturas sin stock','Cobertura'],
    [21,42,18,19,22,15,15,22,23],plan.ranking.flatMap(r=>{
      const stats=inventory.get(r.itemId);
      if (!stats) return [[r.itemId,r.name,null,0,null,null,null,null,'Sin lecturas']];
      return stats.days.map(d=>[r.itemId,r.name,day(d.day),d.count,d.sum/d.count,d.min,d.max,d.zeros,
        d.count===24?'Completa':'Parcial']);
    }));
  log.getColumn('E').numFmt='0.000';
  const today=deliveryDate(plan.window.end);
  const purchases=table('Compras',['Proveedor','Pedido','Entrega prevista','Estado','SKU','Repuesto','Pedidas','Recibidas','Pendientes','Canceladas','Compra unitaria COP','Valor pendiente COP'],
    [25,23,22,22,20,40,14,14,15,15,24,24],plan.inboundOrders.flatMap(o=>o.items.map(i=>{
      const units=pending(o,i);
      return [o.supplier,o.reference,o.expected,deliveryStatus(o,today),i.sku,i.name,i.ordered,i.received,units,
        i.ordered-i.received-units,i.unitCost,units===0?0:i.unitCost==null?null:units*i.unitCost];
    })));
  for (const col of ['K','L']) purchases.getColumn(col).numFmt=money;
  const notes=summary.addRows([
    ['Compras','Saldo pendiente','Todas las compras abiertas y las 30 más recientes cerradas. Revisar las fechas vencidas o posteriores al plazo antes de comprar.'],
    ['Inventario','Unidades locales','Una muestra por hora de Bogotá. La hoja Inventario contiene los días observados. Las fechas ausentes carecen de lecturas.'],
    ['Rotación','Unidades vendidas / media','La media automática requiere todas las horas y una composición estable. La fuente manual corresponde a las fechas seleccionadas en este navegador.'],
  ]);
  for (const note of notes) {note.alignment={wrapText:true,vertical:'middle'};note.height=40;}
  const url = URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  const a=document.createElement('a');
  a.download='plan_meli_'+day(plan.window.end-1)+'_'+settings.days+'d.xlsx';
  a.href=url;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),3000);
}
