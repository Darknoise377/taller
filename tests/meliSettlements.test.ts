import test from 'node:test';
import assert from 'node:assert/strict';
import { compare,hundredths,periodRows,saleBasis,settlementTotals,validDate,type SettlementRow } from '../src/lib/meli/settlements';
import { readSettlements,settlementBook } from '../src/app/admin/meli/components/settlementWorkbook';

const now=Date.parse('2026-12-24T03:00:00Z');
const time=Date.parse('2026-12-22T15:10:00Z');
const row:SettlementRow={id:'2000000988887711',version:0,gross:12000,fee:1000,freight:1000,title:'Pieza',credit:null,time,reason:null,expected:10000,history:[]};
const receipt={reference:'ABC-1',credited:'2026-12-23',amount:10000};
const board={sellerId:'123',now,omitted:0,orders:[row,{...row,id:'2000000988887712'}]};
const sale={status:'paid',meliOrderId:row.id,basePrice:null,createdAt:new Date(now),rawPayload:{total_amount:12100},realCommission:1936,realShippingCost:8200};

test('Compara importes a centavos, incluso cero, sin ocultar diferencias que se compensan',()=>{
  assert.equal(hundredths(0.1+0.2),30);
  assert.equal(hundredths(12.345),null);
  assert.equal(hundredths(null),null);
  const rows=[row,{...row,credit:receipt},{...row,credit:{...receipt,amount:0}},
    {...row,credit:{...receipt,amount:20000}},{...row,expected:null,credit:receipt}];
  assert.deepEqual(rows.map(r=>compare(r).state),['pending','matched','short','extra','review']);
  assert.deepEqual(settlementTotals(rows),{compared:3,credited:30000,expected:30000,short:10000,extra:10000,
    matched:1,pending:1,pendingAmount:10000,unverified:1});
});

test('El neto excluye estimaciones, reembolsos y fletes sin asignar',()=>{
  assert.equal(saleBasis(sale).expected,196400);
  assert.equal(saleBasis({...sale,allocatedShipping:0}).expected,1016400);
  assert.equal(saleBasis({...sale,realCommission:null}).expected,null);
  assert.equal(saleBasis({...sale,realShippingCost:null}).expected,null);
  assert.equal(saleBasis({...sale,allocatedShipping:null}).expected,null);
  assert.equal(saleBasis({...sale,rawPayload:{...sale.rawPayload,payments:[{transaction_amount_refunded:1}]}}).expected,null);
  assert.equal(saleBasis({...sale,status:'cancelled'}).expected,null);
});

test('Aplica cortes de Bogotá y descarta fechas imposibles, futuras y anteriores a la venta',()=>{
  assert.equal(validDate('2026-12-23',time,now),true);
  for (const day of ['2026-12-21','2026-12-24','2026-02-30','22/12/2026']) assert.equal(validDate(day,time,now),false);
  assert.equal(periodRows([row,{...row,time:null}],7,now).length,1);
  assert.equal(periodRows([row,{...row,time:null}],0,now).length,2);
});

test('La plantilla conserva el identificador largo, los centavos y las filas vacías',async()=>{
  const book=await settlementBook(board.sellerId,board.orders);
  const sheet=book.getWorksheet('Pagos')!;
  sheet.getCell('F2').value=19.21;
  sheet.getCell('G2').value='2026-12-23';
  sheet.getCell('H2').value='comp-01';
  const result=await readSettlements(await book.xlsx.writeBuffer(),board);
  assert.deepEqual(result,{errors:[],changes:[{id:row.id,version:0,expected:10000,
    credit:{amount:1921,credited:'2026-12-23',reference:'COMP-01'}}]});
});

test('Detecta fórmulas, edición de lo que debías recibir, otra cuenta y comprobantes repetidos',async()=>{
  const book=await settlementBook(board.sellerId,board.orders);
  const sheet=book.getWorksheet('Pagos')!;
  for(const i of [2,3]){
    sheet.getCell('F'+i).value=0;
    sheet.getCell('G'+i).value='2026-12-23';
    sheet.getCell('H'+i).value='ref-1';
  }
  const errors=async()=>(await readSettlements(await book.xlsx.writeBuffer(),board)).errors;
  assert.match((await errors())[0],/repetido/);
  sheet.getCell('F2').value={formula:'1+1',result:2};
  assert.match((await errors())[0],/fórmulas/);
  sheet.getCell('E2').value=99;
  assert.match((await errors())[0],/debías recibir/);
  sheet.getCell('A2').value='987';
  assert.match((await errors())[0],/Cuenta/);
});
