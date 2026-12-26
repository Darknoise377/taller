import { evidenceKeys,type Evidence } from './differences';
import { parseString } from '@fast-csv/parse';
import { ReleaseError,reportPage,type Movement,type ReleaseData,type ReleaseReport } from './releases';

const root='https://api.mercadopago.com/v1/account/release_report/';
const invalid='Ese reporte de Mercado Pago no se puede leer. Elige el de «Liberaciones» en formato CSV.';
const maxSize=6_000_000;
const required=['DATE','SOURCE_ID','RECORD_TYPE','DESCRIPTION','NET_CREDIT_AMOUNT','NET_DEBIT_AMOUNT'];

function cents(raw:string) {
  if (!/^\d{1,12}([,.]\d{1,2})?$/.test(raw)) return null;
  const [whole,fraction='']=raw.split(/[,.]/);
  const value=Number(whole)*100+Number(fraction.padEnd(2,'0'));
  return value<=10_000_000_000_000?value:null;
}
function instant(raw:string) {
  const normalized=raw.replace(/([+-]\d\d)(\d\d)$/,'$1:$2');
  if (!/^\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(normalized)) return null;
  const day=Date.parse(normalized.slice(0,10)+'T00:00:00Z');
  const result=Date.parse(normalized);
  return Number.isFinite(day) && new Date(day).toISOString().slice(0,10)===normalized.slice(0,10) && Number.isFinite(result)?result:null;
}

export async function parseReleaseCSV(raw:string):Promise<ReleaseData> {
  const text=raw.replace(/^\uFEFF/,'').trimStart();
  const first=text.split(/\r?\n/,1)[0];
  const delimiter=[';',',','\t'].find(d=>first.split(d).length>=required.length);
  if (!delimiter) throw new ReleaseError(invalid);
  let columns:string[]=[];
  const movements:Movement[]=[];
  let ignored=0;
  try {
    const stream=parseString<string[],string[]>(text,{delimiter,ignoreEmpty:true,trim:true});
    for await (const fields of stream) {
      if (!columns.length) {
        columns=fields.map((s:string)=>s.toUpperCase());
        if (new Set(columns).size!==columns.length || !required.every(c=>columns.includes(c))) throw new ReleaseError(invalid);
        continue;
      }
      if (fields.length!==columns.length) throw new ReleaseError(invalid);
      const read=(key:string):string=>fields[columns.indexOf(key)]??'';
      const type=read('RECORD_TYPE').toLowerCase();
      if (['total','initial_available_balance','available_balance'].includes(type)) {ignored++;continue;}
      if (type!=='release') throw new ReleaseError(invalid);
      if (read('CURRENCY_ID') && read('CURRENCY_ID')!=='COP') throw new ReleaseError('El reporte no está en pesos colombianos.');
      const source=read('SOURCE_ID');
      const order=read('ORDER_ID');
      const description=read('DESCRIPTION').toLowerCase();
      if (!source && !order) {ignored++;continue;}
      const evidence:Evidence={};
      for (const key of evidenceKeys) {
        const rawAmount=read(key);
        const n=cents(rawAmount.replace(/^[+-]/,''));
        if (n!==null) evidence[key]=rawAmount.startsWith('-')?-n:n;
      }
      movements.push({source,order,description,timestamp:instant(read('DATE')),
        ...(Object.keys(evidence).length?{evidence}:{}),
        credit:cents(read('NET_CREDIT_AMOUNT')),debit:cents(read('NET_DEBIT_AMOUNT') || '0')});
      if (movements.length>20000) throw new ReleaseError('El reporte trae demasiados pagos. Usa uno de menos días.');
    }
  } catch(e) {
    if (e instanceof ReleaseError) throw e;
    throw new ReleaseError(invalid);
  }
  if (!columns.length) throw new ReleaseError(invalid);
  return {movements,ignored};
}

async function get(path:string,token:string,limit:number) {
  try {
    const response=await fetch(root+path,{method:'GET',headers:{Authorization:'Bearer '+token},
      redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
    if (response.status===401 || response.status===403) throw new ReleaseError('La llave de Mercado Pago no tiene permiso para leer los reportes de pagos.');
    if (response.status===429) throw new ReleaseError('Mercado Pago pide esperar. Intenta otra vez en unos minutos.');
    if (!response.ok || !response.body) throw new ReleaseError('Mercado Pago no entregó el reporte. Actualiza la lista.');
    const reader=response.body.getReader();
    const decoder=new TextDecoder('utf-8',{fatal:true});
    let size=0;
    let text='';
    try {
      for (;;) {
        const {value,done}=await reader.read();
        if (done) break;
        size+=value.byteLength;
        if (size>limit) throw new ReleaseError('El reporte es demasiado grande. Usa uno de menos días.');
        text+=decoder.decode(value,{stream:true});
      }
      return text+decoder.decode();
    } finally {await reader.cancel().catch(()=>undefined);}
  } catch(e) {
    if (e instanceof ReleaseError) throw e;
    throw new ReleaseError('No se pudo consultar Mercado Pago. Intenta otra vez.');
  }
}

type ReportFile=ReleaseReport & {file:string};
function identifier(value:unknown) {
  return (typeof value==='string' || Number.isSafeInteger(value)) && /^\d{1,24}$/.test(String(value))?String(value):'';
}
async function files(sellerId:string,offset:number,token:string) {
  const raw=await get('search?currency_id=COP&format=CSV&limit='+reportPage+'&offset='+offset,token,1_000_000);
  let page;
  try {page=JSON.parse(raw);} catch {throw new ReleaseError('Mercado Pago respondió algo que no se entiende. Intenta otra vez.');}
  if (!Array.isArray(page?.results)) throw new ReleaseError('No se pudo leer la lista de reportes.');
  const reports:ReportFile[]=[];
  for (const r of page.results) {
    if (!r || identifier(r.user_id)!==sellerId || r.currency_id!=='COP' || r.sub_type!=='release' ||
      r.format!=='CSV' || !['enabled','processed'].includes(r.status) || r.is_test || r.is_reserve ||
      !identifier(r.id) || typeof r.file_name!=='string' || !/^[a-zA-Z0-9][\w .-]{0,230}\.csv$/i.test(r.file_name)) continue;
    if (![r.begin_date,r.end_date,r.date_created].every(v=>typeof v==='string' && instant(v)!==null)) continue;
    reports.push({id:String(r.id),start:r.begin_date,end:r.end_date,created:r.date_created,file:r.file_name});
  }
  if (!reports.length && page.results.length && page.results.every((r:{user_id?:unknown})=>identifier(r?.user_id)!==sellerId))
    throw new ReleaseError('Los reportes son de otra cuenta, no de la que está conectada.');
  const more=offset+reportPage<=10000 &&
    (Number.isInteger(page.paging?.total)?offset+reportPage<page.paging.total:page.results.length===reportPage);
  return {reports,more};
}

export async function releaseList(sellerId:string,offset:number) {
  const token=process.env.MELI_MP_ACCESS_TOKEN?.trim();
  if (!token) return {configured:false,reports:[],offset,more:false};
  const {reports,more}=await files(sellerId,offset,token);
  return {configured:true,offset,more,reports:reports.map(({id,start,end,created})=>({id,start,end,created}))};
}

export async function releaseData(sellerId:string,offset:number,id:string) {
  const token=process.env.MELI_MP_ACCESS_TOKEN?.trim();
  if (!token) throw new ReleaseError('Falta la llave de Mercado Pago para traer los pagos.');
  const {reports}=await files(sellerId,offset,token);
  const matches=reports.filter(r=>r.id===id);
  if (matches.length!==1) throw new ReleaseError('Ese reporte ya no está. Actualiza la lista.');
  const report=matches[0];
  const data=await parseReleaseCSV(await get(encodeURIComponent(report.file),token,maxSize));
  const start=Date.parse(report.start),end=Date.parse(report.end);
  if (start>end || data.movements.some(m=>m.timestamp!==null && (m.timestamp<start || m.timestamp>end+999)))
    throw new ReleaseError('El reporte trae pagos de otros días. Créalo otra vez en Mercado Pago.');
  return data;
}
