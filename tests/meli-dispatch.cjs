// Run only after meli-inventory.cjs on an isolated test PostgreSQL database.
const assert = require('node:assert/strict');
const url = new URL(process.env.MELI_TEST_DATABASE_URL || 'file:///missing');
if (!['postgresql:','postgres:'].includes(url.protocol) || !['127.0.0.1','localhost'].includes(url.hostname)
    || url.pathname!=='/meli_test' || url.search || url.hash) throw Error('Se requiere meli_test en localhost');
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
global.fetch = async()=>{throw Error('Red externa deshabilitada');};
const {prisma:db} = require('../src/lib/prisma.ts');
const {meliApi}=require('../src/lib/meli/client.ts');
const {drainMeliJobs}=require('../src/lib/meli/jobs.ts');
const {processMeliOrder}=require('../src/lib/meli/sync.ts');
const {dispatchBoard,refreshShipments,labelPDF,updateDispatchQueue}=require('../src/lib/meli/dispatchService.ts');
const {dispatchRows}=require('../src/lib/meli/dispatch.ts');
(async()=>{
  const token=await db.meliToken.findUniqueOrThrow({where:{id:1}});
  assert.equal(token.accessToken,'test');
  const seller=token.meliUserId;
  const id='80801';
  const ids=['88001','88002'];
  const queueSeller='88009';
  const sale=(order,owner=seller,shipment=id)=>({
    id:Number(order),seller:{id:Number(owner)},currency_id:'COP',status:'paid',
    shipping:{id:Number(shipment)},pack_id:88,order_items:[{item:{id:'MCO1',title:'Filtro',variation_id:34},quantity:1}],
    payments:[],date_created:new Date().toISOString(),buyer:{nickname:'no exponer'},
  });
  const fixture=(meliOrderId,owner=seller,shipmentId=id)=>({
    meliOrderId,status:'paid',shipmentId,rawPayload:sale(meliOrderId,owner,shipmentId),stockState:'debited',
    stockSnapshot:{products:[{id:'a',quantity:1}],combos:[]},
  });
  const queue=Array.from({length:8},(_,i)=>fixture('8810'+i,queueSeller,'8081'+i));
  queue[0].rawPayload.payments=[{transaction_amount_refunded:500}];
  const fixtures=[...ids.map(n=>fixture(n)),...queue];
  const scope={meliOrderId:{in:fixtures.map(o=>o.meliOrderId)}};
  const cache={OR:[{sellerId:seller,shipmentId:id},{sellerId:queueSeller,shipmentId:{in:queue.map(o=>o.shipmentId)}}]};
  assert.equal(await db.meliDispatch.count({where:cache}),0);
  assert.equal(await db.meliOrder.count({where:scope}),0);
  const stock=async()=>(await db.product.findUniqueOrThrow({where:{id:'a'}})).stock;
  const before=await stock();
  try {
    await db.meliOrder.createMany({data:fixtures});
    const ready=shipment=>({id:Number(shipment),sender_id:shipment===id?seller:queueSeller,status:'ready_to_ship',
      substatus:'ready_to_print',mode:'me2',logistic_type:'drop_off',tracking_number:'TEST'});
    meliApi.getShipment=async shipment=>ready(shipment);
    meliApi.getShipmentCosts=async()=>({senders:[]});
    meliApi.getShipmentSla=async()=>({expected_date:'2030-12-22T21:00:00-05:00'});
    meliApi.getOrder=async n=>sale(n);
    meliApi.getPack=async()=>({orders:ids.map(n=>({id:Number(n)}))});
    let pdf=0;
    await db.meliToken.update({where:{id:1},data:{expiresAt:new Date(Date.now()+86400000)}});
    global.fetch=async(url,options)=>{
      assert.equal(url,'https://api.mercadolibre.com/shipment_labels?shipment_ids=80801&response_type=pdf');
      assert.equal(options.headers.Authorization,'Bearer test');
      assert.equal(options.cache,'no-store');
      pdf++;
      return new Response('%PDF-1.4\\nprueba\\n%%EOF');
    };
    const current=async()=>{
      const result=await dispatchBoard(seller);
      assert.ok(result.omitted>=8);
      assert.equal(JSON.stringify(result).includes('no exponer'),false);
      assert.equal(result.orders.some(o=>o.id===queue[0].meliOrderId),false);
      return dispatchRows(result.orders,result.readings,Date.now()).find(r=>r.key===id);
    };
    assert.equal((await current()).orders.length,2);
    assert.deepEqual(await refreshShipments(seller,[id]),{checked:1,failed:0});
    assert.equal((await current()).deadline,Date.parse('2030-12-23T02:00:00Z'));
    assert.ok((await labelPDF(seller,[id])) instanceof ArrayBuffer);
    global.fetch=async()=>Response.json({url:'invalid'});
    await assert.rejects(labelPDF(seller,[id]),/no entregó la etiqueta en PDF/);
    global.fetch=async()=>{throw Error('Descarga inesperada');};
    await assert.rejects(labelPDF(queueSeller,[id]),/No se pudo leer una de las ventas/);
    for(const change of [{status:'cancelled'},{seller:{id:400}},{payments:[{transaction_amount_refunded:100}]},
      {pack_id:null},{order_items:[{item:{id:'MCO1',variation_id:34},quantity:2}]},
      {order_items:[{item:{id:'MCO1',variation_id:35},quantity:1}]}]){
      meliApi.getOrder=async n=>({...sale(n),...change});
      await assert.rejects(labelPDF(seller,[id]),/ventas cambió/);
    }
    meliApi.getOrder=async n=>sale(n);
    for(const orders of [[{id:88001}],[{id:88001},{id:88002},{id:88003}],[{id:88001},{id:88001}]]) {
      meliApi.getPack=async()=>({orders});
      await assert.rejects(labelPDF(seller,[id]),/le falta una venta/);
    }
    meliApi.getPack=async()=>({orders:ids.map(n=>({id:Number(n)}))});
    meliApi.getShipment=async()=>({...ready(id),substatus:'picked_up'});
    await assert.rejects(labelPDF(seller,[id]),/ya no se puede imprimir/);
    assert.equal(pdf,1);
    meliApi.getShipment=async()=>({...ready(id),sender_id:'xxx'});
    assert.equal((await refreshShipments(seller,[id])).failed,1);
    assert.equal((await current()).stage,'unknown');
    assert.equal((await current()).reading.tracking,'TEST');
    meliApi.getShipment=async shipment=>ready(shipment);
    meliApi.getShipmentSla=async()=>{throw Error('Sin plazo');};
    await refreshShipments(seller,[id]);
    assert.equal((await current()).deadline,null);
    assert.equal((await current()).canPrint,true);
    for(const checked of [6,1,0]) assert.deepEqual(await updateDispatchQueue(queueSeller),{checked,failed:0});
    const old=new Date(Date.now()-30*60000);
    await db.meliDispatch.updateMany({where:{sellerId:queueSeller},data:{attempted:old,checkedAt:old,status:'shipped'}});
    assert.equal((await updateDispatchQueue(queueSeller)).checked,0);
    await db.meliDispatch.updateMany({where:{sellerId:queueSeller},data:{status:'handling'}});
    assert.equal((await updateDispatchQueue(queueSeller)).checked,6);
    meliApi.getShipment=async()=>({...ready(id),status:'shipped'});
    const job=await db.job.create({data:{type:'MELI_SHIPMENTS',payload:{resource:'/shipments/'+id},nextAttemptAt:new Date(0)}});
    try {
      assert.deepEqual(await drainMeliJobs(1),{completed:1,errors:0});
      assert.equal((await current()).stage,'transit');
    } finally {
      await db.job.delete({where:{id:job.id}});
    }
    meliApi.getOrder=async n=>({...sale(n),status:'cancelled'});
    meliApi.getShipment=async()=>({...ready(id),substatus:'picked_up'});
    await processMeliOrder(ids[0]);
    meliApi.getShipment=async()=>{throw Error('Sin conexión');};
    await processMeliOrder(ids[1]);
    assert.equal(await db.meliOrder.count({where:{...scope,stockState:'review_return'}}),2);
    assert.equal(await stock(),before);
    console.log('OK despachos, SLA, lotes, cuenta, etiquetas, variantes, reembolsos y cancelaciones');
  } finally {
    await db.meliToken.update({where:{id:1},data:{expiresAt:token.expiresAt}});
    await db.meliDispatch.deleteMany({where:cache});
    await db.meliOrder.deleteMany({where:scope});
  }
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
