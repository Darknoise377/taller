import { previewCosts, sheets, type CostLine } from '@/lib/meli/costImport';

const kinds = ['product','order'] as const;

export async function costWorkbook(lines:CostLine[]) {
  const {default:ExcelJS} = await import('exceljs');
  const book = new ExcelJS.Workbook();
  for (const kind of kinds) {
    const {title,headers} = sheets[kind];
    const sheet = book.addWorksheet(title,{views:[{state:'frozen',xSplit:1,ySplit:1}]});
    sheet.addRow(headers);
    sheet.autoFilter={from:{row:1,column:1},to:{row:1,column:headers.length}};
    headers.forEach((_,i)=>{sheet.getColumn(i+1).width=[39,21,55,26,26,25,25][i];});
    sheet.getColumn(1).numFmt='@';
    sheet.getColumn(2).numFmt='@';
    const header = sheet.getRow(1);
    header.height=34;
    header.alignment={vertical:'middle',wrapText:true};
    header.font={bold:true,color:{argb:'FFFFFFFF'}};
    header.eachCell((cell,i)=>{
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:i===5||i===7?'FF087667':'FF15354C'}};
    });
    for (const line of lines) {
      if (line.kind!==kind) continue;
      const row = sheet.addRow([line.id,line.ref,line.name,line.cost,null,...(kind==='order'?[line.preparation,null]:[])]);
      row.height=32;
      row.alignment={vertical:'middle',wrapText:true};
      for (let i=4;i<=headers.length;i++) {
        const cell=row.getCell(i);
        cell.numFmt='#,##0';
        if (i===5 || i===7) {
          cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFDBF5EB'}};
          cell.dataValidation={type:'whole',operator:'between',allowBlank:true,formulae:[i===5?1:0,100000000000],
            showErrorMessage:true,errorTitle:'Revisa el valor',error:'Escribe pesos, sin puntos ni centavos. Solo la preparación puede ser 0.'};
        }
      }
    }
  }
  return book;
}

export async function downloadCosts(lines:CostLine[]) {
  const book = await costWorkbook(lines);
  const link=document.createElement('a');
  link.href=URL.createObjectURL(new Blob([await book.xlsx.writeBuffer()],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  link.download='costos-mercado-libre.xlsx';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),5000);
}

export async function readCosts(buffer:ArrayBuffer,lines:CostLine[]) {
  const {default:ExcelJS} = await import('exceljs');
  const book = new ExcelJS.Workbook();
  const invalid = 'Al Excel le cambiaron las hojas o los títulos. Descárgalo de nuevo y llénalo.';
  if (buffer.byteLength>3000000) throw Error('El archivo pesa más de 3 MB.');
  try {await book.xlsx.load(buffer);} catch {throw Error('Ese archivo no es el Excel de esta pantalla. Descárgalo de nuevo y llénalo.');}
  if (book.worksheets.length!==2) throw Error(invalid);
  const rows:{kind:CostLine['kind'];line:number;cells:unknown[]}[]=[];
  for (const kind of kinds) {
    const {title,headers}=sheets[kind];
    const sheet=book.getWorksheet(title);
    if (!sheet || sheet.rowCount>20001 || sheet.columnCount>headers.length ||
        headers.some((label,i)=>sheet.getRow(1).getCell(i+1).value!==label)) throw Error(invalid);
    sheet.eachRow((row,line)=>{
      if (line>1) rows.push({kind,line,cells:headers.map((_,i)=>row.getCell(i+1).value)});
    });
  }
  return previewCosts(lines,rows);
}
