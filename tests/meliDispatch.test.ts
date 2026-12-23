import test from 'node:test';
import assert from 'node:assert/strict';
import { beforeHandoff, classifyShipment, dispatchRows, needsDeadline, printableShipment, validDeadline,
  type DispatchOrder, type DispatchReading } from '../src/lib/meli/dispatch';
import { validLabelPDF } from '../src/lib/meli/client';

const now=Date.parse('2026-12-23T04:00:00Z');
const order:DispatchOrder={id:'1',shipmentId:'8',stockState:'debited',status:'paid',refunded:false,date:null,
  lines:[{title:'Filtro',itemId:'MCO1',quantity:2}]};
const shipment={status:'ready_to_ship',substatus:'ready_to_print',mode:'me2',logistic_type:'drop_off'};
const reading:DispatchReading={status:shipment.status,substatus:shipment.substatus,mode:'me2',logistic:'drop_off',
  attempted:now,checkedAt:now,deadline:now+1000,tracking:null};

test('Una guía compartida tiene un solo vencimiento y conserva las dos órdenes',()=>{
  const rows=dispatchRows([order,{...order,id:'2'},{...order,id:'3',shipmentId:'9'},{...order,id:'4',shipmentId:'7'}],
    {8:reading,9:{...reading,deadline:now-1},7:{...reading,deadline:now+3600000}},now);
  assert.deepEqual(rows.map(r=>[r.key,r.late,r.today,r.orders.length]),[
    ['9',true,false,1],['8',false,true,2],['7',false,false,1],
  ]);
  assert.ok(rows.every(r=>r.canPrint));
  assert.equal(validDeadline('2026-12-22T23:00:00-05:00'),now);
  assert.equal(validDeadline('2026-12-23T04:00:00'),null);
  assert.equal(validDeadline('invalidoZ'),null);
});

test('Incidencias en una venta bloquean todo el envío y el Excel de preparación',()=>{
  for(const issue of [{refunded:true},{status:'cancelled'},{stockState:'unmapped'},{stockState:'shortage'},
    {stockState:'review_return'},{stockState:'pending'},{lines:[]},{lines:[{...order.lines[0],quantity:0}]}]) {
    const [row]=dispatchRows([order,{...order,id:'2',...issue}],{8:reading},now);
    assert.equal(row.stage,'issues');
    assert.equal(row.canPrint,false);
    assert.equal(row.deadline,null);
  }
  assert.equal(dispatchRows([{...order,shipmentId:null},{...order,id:'2',shipmentId:null}],{},now).length,2);
});

test('Una venta descontada antes de la migración sigue su envío normal',()=>{
  const sale={...order,stockState:'legacy'};
  assert.equal(classifyShipment([sale],reading).stage,'prepare');
  assert.equal(classifyShipment([sale],{...reading,status:'delivered',substatus:null}).stage,'delivered');
});

test('Una consulta fallida invalida la etiqueta incluso si hay una lectura anterior',()=>{
  const [row]=dispatchRows([order],{8:{...reading,attempted:now+1}},now);
  assert.equal(row.stage,'unknown');
  assert.equal(row.canPrint,false);
  assert.equal(classifyShipment([order]).stage,'unknown');
  assert.equal(classifyShipment([order],{...reading,logistic:null}).stage,'issues');
});

test('Una recogida confirmada impide imprimir y reponer automáticamente',()=>{
  for(const substatus of ['picked_up','in_hub','authorized_by_carrier','in_transit','out_for_delivery']) {
    const s={...shipment,substatus};
    assert.equal(beforeHandoff(s),false);
    assert.equal(printableShipment(s),false);
    assert.equal(needsDeadline(s),false);
    assert.equal(classifyShipment([order],{...reading,substatus}).stage,'transit');
  }
  assert.ok(beforeHandoff(shipment));
  assert.ok(printableShipment({...shipment,substatus:'printed'}));
  assert.equal(printableShipment({...shipment,mode:'me1'}),false);
  assert.equal(beforeHandoff({...shipment,substatus:'unknown'}),false);
});

test('Full, devoluciones y entregas tienen flujos distintos',()=>{
  const full={...shipment,logistic_type:'fulfillment'};
  assert.equal(beforeHandoff(full),false);
  assert.equal(printableShipment(full),false);
  assert.equal(needsDeadline(full),false);
  const stage=(changes:Partial<DispatchReading>)=>classifyShipment([order],{...reading,...changes}).stage;
  assert.equal(stage({logistic:'fulfillment'}),'full');
  assert.equal(stage({status:'delivered'}),'delivered');
  assert.equal(stage({status:'not_delivered'}),'issues');
  assert.equal(stage({status:'shipped',substatus:'returning_to_sender'}),'issues');
});

test('Descarta respuestas JSON y etiquetas PDF truncadas',()=>{
  const valid=(value:string)=>validLabelPDF(new TextEncoder().encode(value).buffer);
  assert.equal(valid('{"url":"example"}'),false);
  assert.equal(valid('%PDF-1.4 truncado'),false);
  assert.equal(valid('%PDF-1.4\nprueba\n%%EOF\n'),true);
});
