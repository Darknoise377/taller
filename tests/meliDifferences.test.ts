import test from 'node:test';
import assert from 'node:assert/strict';
import { difference,differenceRows,differenceTotals,fitsDifference,currentEvidence,type ExplanationLine } from '../src/lib/meli/differences';
import { settlementTotals,type SettlementRow,type SettlementEvent } from '../src/lib/meli/settlements';
import { parseReleaseCSV } from '../src/lib/meli/releaseReports';
import { differenceBook } from '../src/app/admin/meli/components/differenceWorkbook';

const credit={reference:'MP-001',credited:'2026-12-19',amount:845075};
const basis={gross:1200000,fee:100000,freight:200000};
const expected=900000;
const event:SettlementEvent={origin:'mercadopago',at:'2026-12-20T00:00:00Z',actor:'admin',note:'Reporte 1',expected,credit,
  evidence:{MP_FEE_AMOUNT:-100000,TAXES_AMOUNT:-50000}};
const row:SettlementRow={id:'2000000123456789',title:'Repuesto',credit,...basis,expected,reason:null,time:null,history:[event],version:1};
const retention:ExplanationLine={reason:'withholding',amount:-50000};
const freight:ExplanationLine={reason:'shipping',amount:-4925};
const explained=(lines:ExplanationLine[]):SettlementRow=>({...row,version:2,history:[event,
  {origin:'explanation',at:event.at,actor:'admin',credit,expected,note:'Extracto',explanation:{basis,lines}}]});

test('La revisión parcial respeta centavos y los importes originales',()=>{
  const partial=explained([retention]);
  assert.equal(difference(partial)?.remaining,-4925);
  assert.equal(difference(partial)?.stage,'partial');
  const closed=explained([retention,freight]);
  assert.equal(difference(closed)?.remaining,0);
  assert.equal(difference(closed)?.stage,'resolved');
  assert.deepEqual(settlementTotals([closed]),settlementTotals([row]));
  assert.equal(currentEvidence(closed)?.TAXES_AMOUNT,-50000);
});

test('El saldo permite conceptos opuestos y bloquea importes inválidos, repetidos o excesivos',()=>{
  assert.ok(fitsDifference(-50000,[{...retention,amount:-55000},{reason:'compensation',amount:5000}]));
  assert.ok(fitsDifference(1000,[{reason:'promotion',amount:950}]));
  for(const amount of [0,10,-50000.1,-50001,NaN]) assert.equal(fitsDifference(-50000,[{...retention,amount}]),false);
  assert.equal(fitsDifference(-120000,[retention,retention]),false);
  assert.equal(fitsDifference(0,[]),false);
});

test('Una corrección, la desaparición de la base o un cambio de cargos invalidan el desglose',()=>{
  const closed=explained([retention,freight]);
  assert.equal(difference({...closed,fee:90000,freight:210000})?.stage,'changed');
  assert.equal(difference({...closed,expected:null})?.remaining,null);
  assert.equal(difference({...closed,expected:null})?.stage,'blocked');
  const corrected={...closed,history:[...closed.history,{...event,origin:'manual' as const}]};
  assert.equal(difference(corrected)?.stage,'changed');
  assert.equal(currentEvidence(corrected),undefined);
  assert.equal(difference({...closed,credit:null}),null);
  assert.equal(difference({...closed,expected:credit.amount}),null);
  assert.equal(difference(explained([]))?.stage,'open');
});

test('No compensa los faltantes con excedentes ni agrega órdenes sin base',()=>{
  const rows=differenceRows([explained([retention]),{...row,expected:credit.amount-4925},{...row,expected:null},explained([retention,freight])]);
  assert.deepEqual(differenceTotals(rows),{short:4925,extra:4925,blocked:1,resolved:1,pending:2,explained:104925});
});

test('Conserva cargos opcionales del CSV con el signo original sin alterar el abono',async()=>{
  const data=await parseReleaseCSV('DATE;SOURCE_ID;RECORD_TYPE;DESCRIPTION;NET_CREDIT_AMOUNT;NET_DEBIT_AMOUNT;MP_FEE_AMOUNT;TAXES_AMOUNT;FINANCING_FEE_AMOUNT;SHIPPING_FEE_AMOUNT\n'+
    '2026-12-20T00:00:00Z;1;release;payment;8450,75;0;-1000;-500,00;0;desconocido');
  assert.equal(data.movements[0].credit,845075);
  assert.deepEqual(data.movements[0].evidence,{MP_FEE_AMOUNT:-100000,TAXES_AMOUNT:-50000,FINANCING_FEE_AMOUNT:0});
});

test('Excel distingue conceptos históricos de vigentes y preserva ID, importes y decimales',async()=>{
  const partial=explained([retention]);
  const book=await differenceBook(differenceRows([partial,{...partial,id:'2',expected:950000}]));
  const {default:ExcelJS}=await import('exceljs');
  const saved=new ExcelJS.Workbook();
  await saved.xlsx.load(await book.xlsx.writeBuffer());
  assert.equal(saved.worksheets.length,3);
  assert.equal(saved.getWorksheet('Diferencias')!.getCell('A3').value,row.id);
  assert.equal(saved.getWorksheet('Diferencias')!.getCell('J3').value,-49.25);
  assert.equal(saved.getWorksheet('Conceptos vigentes')!.rowCount,2);
  assert.equal(saved.getWorksheet('Historial')!.rowCount,5);
});
