import { batchLimit,compare,hundredths,states,validDate,validRef,type SettlementBoard,type SettlementRow,type SettlementChange } from '@/lib/meli/settlements';
import { bogotaDay } from '@/lib/meli/dispatch';

const columns=['Cuenta','Venta','Versión','Fecha de la venta','Debías recibir','Recibiste','Fecha del pago (AAAA-MM-DD)','Comprobante','Estado','Diferencia','Vendido','Comisión','Envío'];
export async function settlementBook(sellerId:string,rows:SettlementRow[]) {
  const {default:ExcelJS}=await import('exceljs');
  const book=new ExcelJS.Workbook();
  const sheet=book.addWorksheet('Pagos',{views:[{state:'frozen',xSplit:2,ySplit:1}]});
  sheet.addRow(columns);
  sheet.autoFilter='A1:M1';
  [22,25,12,19,24,22,30,32,21,23,20,20,20].forEach((width,i)=>{
    const col=sheet.getColumn(i+1);
    col.width=width;
    if ([1,2,4,7,8].includes(i+1)) col.numFmt='@';
    if ([5,6,10,11,12,13].includes(i+1)) col.numFmt='#,##0.00';
  });
  const header=sheet.getRow(1);
  header.height=27;
  header.font={bold:true,color:{argb:'FFFFFFFF'}};
  header.eachCell((cell,i)=>{cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:i>=6&&i<=8?'FF087667':'FF15354C'}};});
  for (const row of rows) {
    const {state,delta}=compare(row);
    const line=sheet.addRow([sellerId,row.id,row.version,row.time===null?null:bogotaDay(row.time),
      row.expected===null?null:row.expected/100,row.credit?row.credit.amount/100:null,
      row.credit?.credited??null,row.credit?.reference??null,states[state],delta===null?null:delta/100,
      ...[row.gross,row.fee,row.freight].map(v=>v==null?null:v/100)]);
    if (state==='pending') for (const col of [6,7,8])
      line.getCell(col).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFDBF5EB'}};
  }
  return book;
}

export async function downloadSettlements(sellerId:string,rows:SettlementRow[]) {
  const book=await settlementBook(sellerId,rows);
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  link.download='pagos-mercado-libre.xlsx';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),10000);
}

export async function readSettlements(buffer:ArrayBuffer,board:SettlementBoard) {
  if (buffer.byteLength>3000000) throw Error('El archivo supera los 3 MB.');
  const {default:ExcelJS}=await import('exceljs');
  const book=new ExcelJS.Workbook();
  try {await book.xlsx.load(buffer);} catch {throw Error('Ese archivo no es el Excel de esta pantalla. Descárgalo de nuevo y llénalo.');}
  const sheet=book.getWorksheet('Pagos');
  if (!sheet || book.worksheets.length!==1 || sheet.rowCount>20001 || sheet.columnCount!==columns.length ||
      columns.some((label,i)=>sheet.getCell(1,i+1).value!==label)) throw Error('Al Excel le cambiaron la hoja Pagos o sus títulos. Descárgalo de nuevo y llénalo.');
  const index=new Map(board.orders.map(r=>[r.id,r]));
  const refs=new Set(board.orders.flatMap(r=>r.credit?[r.credit.reference]:[]));
  const seen=new Set<string>();
  const errors:string[]=[];
  const changes:SettlementChange[]=[];
  sheet.eachRow((line,i)=>{
    if (i===1) return;
    const fail=(s:string)=>{errors.push('Fila '+i+': '+s);};
    const [seller,id,version,,expected,raw,day,reference]=columns.map((_,j)=>line.getCell(j+1).value);
    if (seller!==board.sellerId || typeof id!=='string') return fail('Cuenta o venta cambiada. Deja esas columnas como venían.');
    if (seen.has(id)) return fail('Esa venta está dos veces.');
    seen.add(id);
    const row=index.get(id);
    if (!row || version!==row.version || (expected!==null && hundredths(expected)===null) || hundredths(expected)!==row.expected)
      return fail('La venta o lo que debías recibir cambió. Descarga el Excel de nuevo.');
    if (row.credit) {
      if (hundredths(raw)!==row.credit.amount || day!==row.credit.credited || reference!==row.credit.reference)
        fail('Ese pago ya está anotado. Corrígelo desde el panel.');
      return;
    }
    if (raw===null && day===null && reference===null) return;
    if (row.expected===null) return fail('Aún no se sabe cuánto debías recibir.');
    const amount=hundredths(raw);
    if (amount===null) return fail('Escribe el valor como número, sin fórmulas y con dos decimales como máximo.');
    if (typeof day!=='string' || !validDate(day,row.time,board.now)) return fail('Revisa la fecha. Va como texto, por ejemplo 2026-12-23.');
    const ref=typeof reference==='string'?reference.trim().toUpperCase():'';
    if (!validRef(ref)) return fail('Revisa el comprobante. Lleva de 2 a 80 letras o números, sin espacios.');
    if (refs.has(ref)) return fail('Comprobante repetido o anotado en otra venta.');
    refs.add(ref);
    changes.push({id,version:row.version,expected:row.expected,credit:{reference:ref,amount,credited:day}});
  });
  if (changes.length>batchLimit) errors.push('Caben hasta '+batchLimit+' pagos nuevos por archivo.');
  if (!changes.length && !errors.length) errors.push('El Excel no trae pagos nuevos.');
  return {changes,errors};
}
