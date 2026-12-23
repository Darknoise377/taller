import test from 'node:test';
import assert from 'node:assert/strict';
import { matchReleases,ReleaseError,type Movement } from '../src/lib/meli/releases';
import { parseReleaseCSV } from '../src/lib/meli/releaseReports';
import type { SettlementRow } from '../src/lib/meli/settlements';

const now=Date.parse('2026-12-22T12:00:00Z');
const row:SettlementRow={id:'2000000000000012',title:'Filtro',expected:820025,credit:null,version:0,
  time:now-3*86400000,gross:1000000,fee:179975,freight:0,reason:null,history:[]};
const source='112345678901234567';
const link={id:row.id,source,eligible:true};
const movement:Movement={order:row.id,source,description:'payment',timestamp:now-3600000,credit:820025,debit:0};
const result=(moves:Movement[],orders=[row],links=[link])=>matchReleases({movements:moves,ignored:1},links,orders,now);
const header='DATE;SOURCE_ID;RECORD_TYPE;DESCRIPTION;NET_CREDIT_AMOUNT;NET_DEBIT_AMOUNT;ORDER_ID;METADATA';

test('Liberaciones conserva identificadores como texto y usa Bogotá al cambiar de día',async()=>{
  const data=await parseReleaseCSV('\uFEFF'+header+'\r\n2026-12-22T02:15:01+0000;'+source+';release;payment;8200,25;0;'+row.id+';"dato;privado"\r\n;;total;;50000;;;');
  const preview=matchReleases(data,[link],[row],now);
  assert.equal(preview.ignored,1);
  assert.equal(preview.rows[0].state,'match');
  assert.deepEqual(preview.rows[0].change?.credit,{amount:820025,reference:'MP-'+source,credited:'2026-12-21'});
  assert.equal(JSON.stringify(preview).includes('privado'),false);
});

test('Un ajuste, un débito o una referencia dudosa no se incluyen en el cobro',()=>{
  for (const change of [{description:'chargeback'},{order:'99'},{debit:10},{credit:0},{credit:null},
    {timestamp:now+1},{timestamp:0},{timestamp:null}]) {
    assert.equal(result([{...movement,...change}]).rows[0].change,null);
  }
  for(const other of [movement,{...movement,source:'345'},{...movement,description:'refund'},{...movement,description:'shipping',source:'555'}])
    assert.equal(result([movement,other]).rows[0].state,'review');
  assert.equal(result([movement],[row],[link,{...link,id:'22'}]).rows[0].state,'review');
  assert.equal(result([movement],[row],[{...link,eligible:false}]).rows[0].state,'review');
  assert.equal(result([movement],[row],[]).unlinked,1);
});

test('Se distinguen excedentes, registros idénticos y correcciones manuales',()=>{
  const match=result([movement]).rows[0];
  assert.equal(result([{...movement,credit:910000}]).rows[0].state,'difference');
  assert.equal(result([movement],[{...row,credit:match.change!.credit,version:1}]).rows[0].state,'existing');
  assert.equal(result([movement],[{...row,credit:{...match.change!.credit!,reference:'OTRO'}}]).rows[0].state,'review');
  assert.equal(result([movement],[{...row,version:2}]).rows[0].change,null);
  assert.equal(result([movement],[{...row,expected:null}]).rows[0].change,null);
});

test('Rechaza CSV incompleto y monedas ajenas. Los importes ambiguos quedan en revisión',async()=>{
  await assert.rejects(parseReleaseCSV('DATE,SOURCE_ID'),ReleaseError);
  await assert.rejects(parseReleaseCSV(header+'\n1;2'),ReleaseError);
  await assert.rejects(parseReleaseCSV(header+';CURRENCY_ID\n2026-12-20T00:00:00Z;2;release;payment;100;0;;;USD'),ReleaseError);
  const data=await parseReleaseCSV(header.replaceAll(';',',')+'\n2026-12-20T00:00:00Z,'+source+',release,payment,"1,000.50",0,,');
  assert.equal(data.movements[0].credit,null);
});
