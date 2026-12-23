// Run only after meli-inventory.cjs on an isolated test PostgreSQL database.
const assert = require('node:assert/strict');
const url = new URL(process.env.MELI_TEST_DATABASE_URL || 'file:///missing');
if (!['postgresql:','postgres:'].includes(url.protocol) || !['127.0.0.1','localhost'].includes(url.hostname)
    || url.pathname!=='/meli_test' || url.search || url.hash) throw Error('Se requiere meli_test en localhost');
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
global.fetch = async()=>{throw Error('Red externa deshabilitada');};
const {prisma:db} = require('../src/lib/prisma.ts');
const {consultReleases,saveSettlements,SettlementConflict}=require('../src/lib/meli/settlementService.ts');
const {ReleaseError}=require('../src/lib/meli/releases.ts');
(async()=>{
  const token=await db.meliToken.findUniqueOrThrow({where:{id:1}});
  assert.equal(token.accessToken,'test');
  const sellerId=token.meliUserId;
  const ids=['97001','97002','97003','97004','97005','97006'];
  const scope={meliOrderId:{in:ids}};
  assert.equal(await db.meliOrder.count({where:scope}),0);
  const approved=id=>({id,status:'approved',transaction_amount_refunded:0});
  const raw=(i)=>({id:Number(ids[i]),seller:{id:Number(sellerId)},currency_id:'COP',status:'paid',
    date_created:'2025-11-01T10:00:00-05:00',total_amount:12000,order_items:[{item:{id:'MCO1',title:'Filtro'},quantity:1}],
    buyer:{email:'privado@example.test'},payments:i===4?[approved(734),approved(799)]:[approved(i===3?732:730+i)]});
  const report={id:998811,user_id:Number(sellerId),account_id:12345,currency_id:'COP',sub_type:'release',
    begin_date:'2025-11-01T00:00:00Z',end_date:'2025-11-30T23:59:59Z',date_created:'2025-12-01T12:00:00Z',
    file_name:'release-report-123.csv',format:'CSV',status:'enabled'};
  const request={action:'releases',sellerId,offset:0};
  const preview=()=>consultReleases({...request,reportId:String(report.id)});
  const testOrigin='https://api.mercadopago.com/v1/account/release_report/';
  let response=report,fail=false,value='9999.75',count=0;
  global.fetch=async(url,init)=>{
    assert.equal(init.method,'GET');
    assert.equal(init.headers.Authorization,'Bearer test-mp');
    assert.equal(init.redirect,'error');
    assert.equal(init.cache,'no-store');
    if(fail) return new Response('secret',{status:403});
    if(url.startsWith(testOrigin+'search?'))return Response.json({paging:{total:1},results:[response]});
    assert.equal(url,testOrigin+report.file_name);
    count++;
    return new Response(['DATE;SOURCE_ID;RECORD_TYPE;DESCRIPTION;NET_CREDIT_AMOUNT;NET_DEBIT_AMOUNT;TAXES_AMOUNT',
      ...[730,731,732,734,735,800].map(id=>'2025-11-03T03:00:00Z;'+id+';release;payment;'+(id===731?'8500':value)+';0;-100.25'),
      '2025-11-04T03:00:00Z;735;release;refund;0;9600;'].join('\n'));
  };
  try {
    delete process.env.MELI_MP_ACCESS_TOKEN;
    assert.equal((await consultReleases(request)).configured,false);
    process.env.MELI_MP_ACCESS_TOKEN='test-mp';
    await db.meliOrder.createMany({data:ids.map((meliOrderId,i)=>({meliOrderId,status:'paid',rawPayload:raw(i),realCommission:1000.25,realShippingCost:1000}))});
    await assert.rejects(consultReleases({...request,sellerId:'987'}),SettlementConflict);
    fail=true;
    await assert.rejects(preview(),e=>e instanceof ReleaseError && !e.message.includes('secret'));
    fail=false;
    response={...report,user_id:987};
    await assert.rejects(preview(),ReleaseError);
    for(const invalid of [{is_test:true},{file_name:'../test.csv'},{currency_id:'USD'},{format:'XLSX'}]){
      response={...report,...invalid};
      await assert.rejects(preview(),ReleaseError);
    }
    assert.equal(count,0);
    response=report;
    const list=await consultReleases(request);
    assert.equal(list.reports[0].id,String(report.id));
    assert.equal(JSON.stringify(list).includes('release-report'),false);
    const result=await preview();
    assert.equal(JSON.stringify(result).includes('privado'),false);
    assert.equal(result.unlinked,1);
    assert.deepEqual(result.rows.map(r=>r.state),['match','difference','review','review','review']);
    const changes=result.rows.flatMap(r=>r.change?[r.change]:[]);
    const body={action:'save',origin:'mercadopago',note:'Prueba de liberaciones',confirm:true,reportId:'998811',offset:0,sellerId,changes};
    const save=(input=body)=>saveSettlements(input,'test-mp-user');
    const edited=structuredClone(body);
    edited.changes[0].credit.amount++;
    await assert.rejects(save(edited),SettlementConflict);
    value='7880';
    await assert.rejects(save(),SettlementConflict);
    value='9999.75';
    await db.meliOrder.update({where:{meliOrderId:ids[1]},data:{rawPayload:{...raw(1),payments:[approved(987654)]}}});
    await assert.rejects(save(),SettlementConflict);
    assert.equal(await db.meliSettlement.count({where:scope}),0);
    await db.meliOrder.update({where:{meliOrderId:ids[1]},data:{rawPayload:raw(1)}});
    const results=await Promise.allSettled([save(),save()]);
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
    assert.equal(await db.meliSettlement.count({where:scope}),2);
    const record=await db.meliSettlement.findUniqueOrThrow({where:{meliOrderId:ids[0]}});
    assert.equal(record.reference,'MP-730');
    assert.equal(record.credited.toISOString().slice(0,10),'2025-11-02');
    assert.equal(record.history[0].origin,'mercadopago');
    assert.deepEqual(record.history[0].evidence,{TAXES_AMOUNT:-10025});
    assert.ok(record.history[0].note.includes('998811'));
    assert.equal((await preview()).rows.filter(r=>r.state==='existing').length,2);
    await assert.rejects(save(),SettlementConflict);
    console.log('OK MP, aislamiento, consulta GET, pagos compartidos, reembolsos, manipulación, cambios y concurrencia');
  } finally {
    await db.meliSettlement.deleteMany({where:scope});
    await db.meliOrder.deleteMany({where:scope});
  }
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
