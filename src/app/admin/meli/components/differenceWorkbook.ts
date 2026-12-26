import { bogotaDay } from '@/lib/meli/dispatch';
import { currentEvidence,eventLabel,evidenceKeys,reasons,reportFields,stages,type Difference } from '@/lib/meli/differences';

const cop=(amount:number|null|undefined)=>amount==null?null:amount/100;
/** «2026-12-23 14:05», as the clock of the shop says it. */
const bogotaTime=(at:string)=>new Date(Date.parse(at)-5*3600000).toISOString().slice(0,16).replace('T',' ');
export async function differenceBook(rows:Difference[]) {
  const {default:ExcelJS}=await import('exceljs');
  const book=new ExcelJS.Workbook();
  function sheet(title:string,columns:string[],money:number[]) {
    const tab=book.addWorksheet(title,{views:[{state:'frozen',xSplit:1,ySplit:1}]});
    tab.addRow(columns);
    tab.autoFilter={from:{row:1,column:1},to:{row:1,column:columns.length}};
    columns.forEach((label,i)=>{
      const col=tab.getColumn(i+1);
      col.width=['Nota','Repuesto'].includes(label)?48:Math.max(label.length+4,22);
      if (money.includes(i+1)) col.numFmt='#,##0.00;[Red]-#,##0.00;0.00';
      if (['Venta','Comprobante','Usuario'].includes(label)) col.numFmt='@';
    });
    const head=tab.getRow(1);
    head.height=28;
    head.font={bold:true,color:{argb:'FFFFFFFF'}};
    head.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF17445A'}};
    return tab;
  }
  const main=sheet('Diferencias',['Venta','Fecha de la venta','Comprobante','Repuesto','Estado','Debías recibir','Recibiste',
    'Diferencia','Explicado','Falta explicar',...evidenceKeys.map(k=>reportFields[k]+' según Mercado Pago')],
    [6,7,8,9,10,...evidenceKeys.map((_,i)=>11+i)]);
  const concepts=sheet('Qué las explica',['Venta','Comprobante','Qué fue','Cuánto','Nota'],[4]);
  const log=sheet('Historial',['Venta','Fecha','Usuario','Qué se hizo','Comprobante','Debías recibir','Recibiste','Qué fue','Nota'],[6,7]);
  for (const d of rows) {
    const {row}=d;
    const evidence=currentEvidence(row);
    main.addRow([row.id,row.time===null?null:bogotaDay(row.time),row.credit?.reference,row.title,stages[d.stage],
      cop(row.expected),cop(row.credit?.amount),cop(d.delta),d.delta===null?null:cop(d.explained),cop(d.remaining),
      ...evidenceKeys.map(k=>cop(evidence?.[k]))]);
    for (const l of d.lines) concepts.addRow([row.id,row.credit?.reference,reasons[l.reason],cop(l.amount),row.history.at(-1)?.note]);
    for (const e of row.history) log.addRow([row.id,bogotaTime(e.at),e.actor,eventLabel(e),e.credit?.reference,cop(e.expected),
      cop(e.credit?.amount),e.explanation?.lines.map(l=>reasons[l.reason]+' '+cop(l.amount)).join(', '),e.note]);
  }
  return book;
}

export async function downloadDifferences(rows:Difference[]) {
  const book=await differenceBook(rows);
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  link.download='diferencias-mercado-libre.xlsx';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),10000);
}
