// Notices, their queue, the connection callback and the token renewal. Run after meli-inventory.cjs, on the same disposable database.
const assert = require('node:assert/strict');
const url = new URL(process.env.MELI_TEST_DATABASE_URL || 'file:///missing');
if (!['postgresql:','postgres:'].includes(url.protocol) || !['127.0.0.1','localhost'].includes(url.hostname)
    || url.pathname !== '/meli_test' || url.search || url.hash) throw Error('Se requiere meli_test en localhost');
process.env.DATABASE_URL = process.env.DIRECT_URL = url.href;
Object.assign(process.env,{MELI_APP_ID:'77',MELI_SECRET_KEY:'qa',MELI_REDIRECT_URI:'https://tienda.test/api/meli/callback'});
let renewals = [], answer;
global.fetch = async (target,{body}={}) => {
  if (!String(target).endsWith('/oauth/token')) throw Error('Red externa deshabilitada');
  renewals.push(Object.fromEntries(body));
  return answer();
};
console.warn = () => {};
// Routes run outside a Next.js request here, so its context is replaced.
const replace = (name,more) => { const real = require(name); require.cache[require.resolve(name)].exports = {...real,...more}; };
let waiting = [], jar = {};
replace('next/server',{after:task=>{waiting.push(task);}});
replace('next/headers',{cookies:async()=>({get:name=>jar[name] && {value:jar[name]}})});
const { prisma: db } = require('../src/lib/prisma.ts');
const { meliApi, MeliApiError } = require('../src/lib/meli/client.ts');
const { drainMeliJobs } = require('../src/lib/meli/jobs.ts');
const { getValidToken } = require('../src/lib/meli/auth.ts');
const { POST } = require('../src/app/api/webhooks/meli/route.ts');
const { GET: callback } = require('../src/app/api/meli/callback/route.ts');
const past = {nextAttemptAt:new Date(0)};
const send = async body => { const r = await POST(new Request('https://tienda.test/api/webhooks/meli',{method:'POST',body:typeof body==='string'?body:JSON.stringify(body)})); return [r.status,await r.json()]; };
const notice = (topic,resource,more) => ({topic,resource,user_id:123,application_id:77,sent:new Date().toISOString(),...more});

(async()=>{
  const original = await db.meliToken.findUniqueOrThrow({where:{id:1}});
  assert.equal(original.accessToken,'test');
  await db.job.deleteMany();

  // MeLi does not sign its notices: a real one has no x-signature and must be stored.
  assert.deepEqual(await send(notice('orders_v2','/orders/9001')),[200,{ok:true}]);
  assert.deepEqual(await send(notice('orders_v2','/orders/9001')),[200,{ok:true}]);
  assert.equal(await db.job.count(),1,'un trabajo por orden');
  assert.equal((await db.job.findFirst()).payload.orderId,'9001');
  assert.equal(waiting.length,2);
  for (const other of ['no es json','x'.repeat(10001),'',notice('orders_v2','/orders/1',{user_id:5}),notice('orders_v2','/orders/1',{application_id:5}),
    notice('payments','/payments/1'),notice('items','/items/MLA1'),notice('orders_v2','/orders/1/../../users/me')])
    assert.deepEqual(await send(other),[200,{ignored:true}]);
  assert.equal(await db.job.count(),1);

  let orders = 0;
  meliApi.getOrder = async () => { orders++; throw new MeliApiError(404,'no existe'); };
  for (let n=0; n<5; n++) { await db.job.updateMany({data:past}); await drainMeliJobs(); }
  const missing = await db.job.findFirst();
  assert.deepEqual([missing.status,missing.attempts,orders],['FAILED',3,3],'una orden inexistente no se consulta durante una hora');
  assert.match(missing.lastError,/no encontró/);

  await db.job.deleteMany();
  await send(notice('shipments','/shipments/424242'));
  await send(notice('items','/items/MCO808080'));
  meliApi.getItem = async () => { throw Error('no debe consultar publicaciones ajenas'); };
  for (let n=0; n<6; n++) { await db.job.updateMany({where:{status:'PENDING'},data:past}); await drainMeliJobs(); }
  const [shipment,item] = await db.job.findMany({orderBy:{id:'asc'}});
  assert.deepEqual([shipment.status,shipment.attempts,item.status,item.attempts],['COMPLETED',6,'COMPLETED',1]);
  assert.match(shipment.lastError,/no es de una venta de esta cuenta/);
  assert.match(item.lastError,/no está unida a un repuesto/);

  await db.job.deleteMany();
  await db.job.createMany({data:Array.from({length:300},(_,i)=>({type:'MELI_ORDERS_V2',payload:{orderId:String(i)}}))});
  assert.equal((await send(notice('orders_v2','/orders/9002')))[0],200);
  assert.equal(await db.job.count(),300,'la cola tiene un límite');
  await db.job.deleteMany();

  // Only an administrator can finish the connection with MeLi.
  jar = {meli_pkce_verifier:'verificador-ajeno'};
  answer = () => Response.json({access_token:'intruso',refresh_token:'intruso',expires_in:21600,user_id:999});
  const denied = await callback(new Request('https://tienda.test/api/meli/callback?code=TG-1'));
  assert.match(denied.headers.get('location'),/error=unauthorized/);
  assert.equal(renewals.length,0);
  assert.equal((await db.meliToken.findUniqueOrThrow({where:{id:1}})).meliUserId,'123');

  // Each refresh token works once, so parallel requests share a single renewal.
  const expire = refreshToken => db.meliToken.update({where:{id:1},data:{accessToken:'viejo',refreshToken,expiresAt:new Date(0)}});
  await expire('uno');
  answer = async () => { await new Promise(r=>setTimeout(r,60)); return Response.json({access_token:'nuevo',refresh_token:'dos',expires_in:21600}); };
  assert.deepEqual(await Promise.all(Array.from({length:5},getValidToken)),Array(5).fill('nuevo'));
  assert.deepEqual(renewals.map(r=>r.refresh_token),['uno']);
  assert.equal((await db.meliToken.findUniqueOrThrow({where:{id:1}})).refreshToken,'dos');

  // Another instance used it first: MeLi rejects this one and the stored token is used.
  await expire('tres');
  answer = async () => { await db.meliToken.update({where:{id:1},data:{accessToken:'de-otro',refreshToken:'cuatro',expiresAt:new Date(Date.now()+9e6)}});
    return Response.json({error:'invalid_grant'},{status:400}); };
  assert.equal(await getValidToken(),'de-otro');

  // The account was connected again during the renewal: the newer token is not overwritten.
  await expire('cinco');
  answer = async () => { await db.meliToken.update({where:{id:1},data:{accessToken:'reconectado',refreshToken:'seis',expiresAt:new Date(Date.now()+9e6)}});
    return Response.json({access_token:'tarde',refresh_token:'siete',expires_in:21600}); };
  assert.equal(await getValidToken(),'reconectado');
  assert.equal((await db.meliToken.findUniqueOrThrow({where:{id:1}})).refreshToken,'seis');

  await expire('ocho');
  answer = () => Response.json({error:'invalid_grant'},{status:400});
  await assert.rejects(getValidToken,error=>error instanceof MeliApiError && error.status===401);

  const {id,...data} = original;
  await db.meliToken.update({where:{id},data});
  console.log('OK avisos sin firma, duplicados, ajenos, límite de cola, reintentos, conexión solo de administrador y renovación única');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>db.$disconnect());
