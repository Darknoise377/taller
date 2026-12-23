'use client';

import { useMemo, useState } from 'react';
import { Alert, Button, Input, InputNumber, Select, Tag, message } from 'antd';
import { DownloadOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ListingRow, MeliConfig, MeliOrderRow } from '../types';
import { paidSales } from '@/lib/meli/analytics';
import { buildPlan, defaults, type Part, type PlanSettings } from '@/lib/meli/planning';
import { formatCurrency as money } from '@/utils/formatCurrency';
import { percent } from './MeliPerformance';
import { useChannel } from './channelTools';
import MeliReprice, {type ReviewData} from './MeliReprice';
import MeliCosts from './MeliCosts';
import MeliPurchases from './MeliPurchases';
import type { InboundOrder } from '@/lib/meli/inbound';
import MeliInventory from './MeliInventory';
import { inventoryStats, withStockSignals, type StockHistory } from '@/lib/meli/stockHistory';
import MeliPortfolio from './MeliPortfolio';
import { costLines } from '@/lib/meli/costImport';
import { initialGoals, portfolio, type Goals } from '@/lib/meli/portfolio';
import {exportPlan} from './planWorkbook';

const filters:Record<string,string[][]> = {
  stock:[['all','Toda la demanda'],['buy','Por comprar'],['incoming','Con pedidos pendientes'],['missing','Sin costo'],['estimated','Con estimaciones']],
  abc:[['all','Todas las clases'],['A','Clase A'],['B','Clase B'],['C','Clase C'],['—','Sin importe']],
  alerts:[['all','Todos los grupos'],...['Reposición','Rentabilidad','Demanda','Conversión','Datos'].map(v=>[v,v])],
};
const date = (value:number)=>new Date(value).toLocaleDateString('es-CO',{timeZone:'America/Bogota',day:'numeric',month:'short',year:'numeric'});
const limits = {lead:[0,180],reserve:[0,90],cycle:[1,180]} as const;
const labels = {lead:'Entrega',reserve:'Reserva',cycle:'Ciclo de compra'};
function savedSettings():PlanSettings {
  try {
    const prefs = JSON.parse(localStorage.getItem('meli.plan.v1') ?? '{}');
    if ([7,30,90].includes(prefs.days) && (Object.keys(limits) as (keyof typeof limits)[]).every(k=>
      Number.isInteger(prefs[k]) && prefs[k]>=limits[k][0] && prefs[k]<=limits[k][1])) return prefs;
  } catch { /* Settings are optional */ }
  return defaults;
}
type Props = { startWithCosts?:boolean; listings:ListingRow[];orders:MeliOrderRow[];config:MeliConfig|null;now:number;connected:boolean;
  refresh:()=>Promise<void>;openSettings:()=>void;openSheet:(key:string)=>void };

export default function MeliPlan({startWithCosts,listings,orders,config,now,connected,refresh,openSettings,openSheet}:Props) {
  const catalog = useChannel<ReviewData & {parts:Part[];sellerId:string;inbound:InboundOrder[]}>(connected?{action:'catalog'}:null,'/api/admin/meli/plan');
  const [settings,change] = useState(savedSettings);
  const history = useChannel<StockHistory>(connected?{action:'history',days:settings.days}:null,'/api/admin/meli/plan');
  const [purchaseId,openPurchase]=useState<string>();
  const [rotationId,focusRotation] = useState<string>();
  const [inventoryId,inspect] = useState<string>();
  const [section,setSection] = useState<string>(startWithCosts?'costs':'stock');
  const [goals,setGoals] = useState<Goals>(initialGoals);
  const [averages,setAverages] = useState<Record<string,number>>(()=> {
    try {return JSON.parse(localStorage.getItem('meli.averages.v1')??'{}')??{};} catch {return {};}
  });
  const [filter,setFilter] = useState('all');
  const [query,search] = useState('');
  const [limit,show] = useState(10);
  const [selected,select] = useState<string>();
  const [exporting,work] = useState(false);
  const data = catalog.data;
  const sales = useMemo(()=>paidSales(orders,config),[orders,config]);
  const basePlan = useMemo(()=>data && buildPlan(sales,data.offers,data.parts,listings,settings,now,data.inbound),[data,sales,listings,settings,now]);
  const inventory=useMemo(()=>inventoryStats(history.data,basePlan?.window??{start:0,end:0}),[history.data,basePlan]);
  const plan=useMemo(()=>basePlan && withStockSignals(basePlan,inventory),[basePlan,inventory]);
  if (!connected) return <Alert type="info" message="Conecta MeLi para preparar el plan." action={<Button onClick={openSettings}>Ajustes</Button>}/>;
  if (!data || !plan) return catalog.status;
  const wrongPeriod=history.data && history.data.end!==plan.window.end;
  const canQuote = config?.fixedCostMode==='operating' || config?.fixedCostMode==='shipping';
  const buy = plan.stock.filter(p=>p.buy>0);
  const mix = section==='mix' ? portfolio(plan,settings.days,goals,averages,inventory) : [];
  const setAverage = (key:string,value:number|null)=>{
    const next={...averages};
    if (value==null) delete next[key];
    else next[key]=value;
    setAverages(next);
    try {localStorage.setItem('meli.averages.v1',JSON.stringify(next));} catch { /* Session only. */ }
  };
  const names = {stock:'Reposición',purchases:'Compras',history:'Inventario',abc:'Clasificación ABC',costs:'Costos',mix:'Rentabilidad',alerts:'Oportunidades',price:'Precios'};
  const switchTo = (key:string)=>{
    openPurchase(undefined);focusRotation(undefined);setSection(key); search(''); show(10); setFilter('all');
  };
  const showPurchase=(id?:string)=>{
    switchTo('purchases');openPurchase(id);
    document.querySelector('.mp-switch')?.scrollIntoView({block:'start'});
  };
  const showHistory = (id:string)=>{
    inspect(id);switchTo('history');
    document.querySelector('.mp-switch')?.scrollIntoView({block:'start'});
  };
  const pricing = (itemId:string)=>{
    select(itemId); switchTo('price');
    document.querySelector('.mp-switch')?.scrollIntoView({block:'start'});
  };
  const update = (next:PlanSettings)=>{
    change(next);show(10);
    try {localStorage.setItem('meli.plan.v1',JSON.stringify(next));} catch { /* In-memory settings still apply. */ }
  };
  const refreshAll = ()=>{catalog.refresh();history.refresh();void refresh();};
  const matches = (value:string)=>value.toLocaleLowerCase('es').includes(query.trim().toLocaleLowerCase('es'));
  const stock = plan.stock.filter(p=>matches(p.name+' '+(p.sku??'')) && (filter==='all' ||
    filter==='buy' && p.buy || filter==='incoming' && (p.inbound || p.delayed || p.later) || filter==='missing' && !p.cost || filter==='estimated' && p.estimated));
  const items = plan.ranking.filter(r=>matches(r.name+' '+r.itemId) && (filter==='all'||r.grade===filter));
  const alerts = plan.signals.filter(s=>matches([s.title,s.reason,s.order,s.itemId].join(' ')) && (filter==='all'||filter===s.kind));
  const count = section==='stock'?stock.length:section==='abc'?items.length:alerts.length;
  const linked = new Set(data.offers.map(o=>o.itemId));
  const shares = ['A','B','C'].map(grade=>{
    const rows=plan.ranking.filter(r=>r.grade===grade);
    return {grade,count:rows.length,share:rows.reduce((s,r)=>s+r.share,0)};
  });
  return <div className="meli-control mg-area mp-area">
    <div className="mc-heading">
      <div><h2>Plan comercial</h2><small>{date(plan.window.start)} – {date(plan.window.end-1)} · Días completos en Bogotá</small></div>
      <div className="mc-actions">
        <Select aria-label="Días de demanda" value={settings.days} onChange={days=>update({...settings,days})}
          options={[7,30,90].map(value=>({value,label:value+' días'}))}/>
        <Button icon={<ReloadOutlined/>} onClick={refreshAll}>Actualizar</Button>
        <Button icon={<DownloadOutlined/>} type="primary" disabled={history.loading || !!wrongPeriod} loading={exporting} onClick={async()=>{
          work(true);
          try {await exportPlan(plan,settings,goals,averages,inventory);} catch {message.error('No se pudo crear el Excel.');} finally {work(false);}
        }}>Exportar plan</Button>
      </div>
    </div>
    <div className="mg-facts">
      <div><small>Compra neta en unidades</small><b>{plan.units}</b><small>{buy.length} {buy.length===1?'referencia':'referencias'}</small></div>
      <div><small>Presupuesto conocido</small><b>{plan.missingCost && !plan.amount ? 'Pendiente' : money(plan.amount)}</b>
        <small>{plan.missingCost?plan.missingCost+' referencias sin costo':'Compras sugeridas · COP'}</small></div>
      <div><small>Ventas asignadas al ABC</small><b>{money(plan.gross)}</b><small>{plan.orderCount} {plan.orderCount===1?'orden analizada':'órdenes analizadas'}</small></div>
      <div><small>Oportunidades</small><b>{plan.signals.length}</b><small>{plan.signals.filter(s=>s.priority===1).length} de prioridad alta</small></div>
    </div>
    {!!(plan.missingMovements || plan.excludedGross || plan.unknownGross || plan.undated) &&
      <Alert type="warning" showIcon message="Cobertura parcial de datos"
        description={plan.missingMovements+' órdenes sin composición · '+money(plan.excludedGross)+' sin asignar al ABC · '+plan.unknownGross+' sin importe · '+plan.undated+' sin fecha en el historial'}/>}
    <div className="mc-switch mp-switch" role="group" aria-label="Sección del plan">
      {Object.entries(names).map(([key,name])=><button key={key} type="button" aria-pressed={section===key} onClick={()=>switchTo(key)}>{name}</button>)}
    </div>
    {wrongPeriod && <Alert type="warning" message="Cambió el día de Bogotá. Actualiza el plan para alinear ventas e inventario." action={<Button onClick={refreshAll}>Actualizar plan</Button>}/>}
    {(history.error || section==='history' || section==='mix') && history.status}
    {section==='purchases'? <MeliPurchases plan={plan} sellerId={data.sellerId} lead={settings.lead} initial={purchaseId}
        parts={data.parts.filter(p=>p.meliExport || data.offers.some(o=>o.components.some(c=>c.id===p.id)))}
        refresh={id=>{openPurchase(id);refreshAll();}}/> :
      section==='history'? history.data && !wrongPeriod && <MeliInventory key={plan.window.start}
        plan={plan} rows={inventory} history={history.data} selected={inventoryId} select={inspect}
        reload={history.refresh} openRotation={id=>{setGoals({...goals,mode:'rotation'});switchTo('mix');focusRotation(id);}}/> :
      section==='costs'? <MeliCosts key={plan.window.start+"-"+plan.window.end} lines={costLines(data.parts,data.offers,sales,plan.window)} sales={sales} refresh={refreshAll}/> :
      section==='mix'? <MeliPortfolio initialItem={rotationId} rows={mix} goals={goals} update={setGoals} linked={linked} price={pricing}
        inspect={showHistory}
        setAverage={setAverage} costs={()=>switchTo('costs')}/> :
      section==='price'? <>
      {!canQuote && <Alert type="warning" message="Clasifica el costo fijo antes de solicitar precios." action={<Button onClick={openSettings}>Ir a ajustes</Button>}/>}
      <MeliReprice canQuote={canQuote} data={data} selected={selected} select={select} refresh={refreshAll}/>
    </> :
      <section>
        {section==='stock' && <>
          <div className="mc-heading"><h3>Compras sugeridas</h3><div className="mc-actions"><Button size="small" onClick={()=>update(defaults)}>Restablecer</Button>
            <Button size="small" onClick={()=>showPurchase('new')}>Registrar pedido</Button></div></div>
          <div className="mp-policy">
            {(Object.keys(limits) as (keyof typeof limits)[]).map(k=><label key={k}>{labels[k]}
              <InputNumber aria-label={labels[k]} min={limits[k][0]} max={limits[k][1]} precision={0} suffix="días" value={settings[k]}
                onChange={v=>{if(v!=null && Number.isInteger(v) && v>=limits[k][0] && v<=limits[k][1]) update({...settings,[k]:v});}}/>
            </label>)}
          </div>
          <p>Al llegar al punto de pedido de {settings.lead+settings.reserve} días, se sugiere cubrir {settings.lead+settings.reserve+settings.cycle} días de consumo. La compra neta descuenta del objetivo el stock local y las entregas previstas en ese plazo. Solo se usa la demanda de MeLi.</p>
          {plan.stock.some(p=>p.delayed || p.later) && <Alert type="warning" showIcon
            message="Hay entregas atrasadas o posteriores al plazo. Revisa esas compras antes de repetir un pedido."
            action={<Button onClick={()=>showPurchase()}>Ver compras</Button>}/>}
          <p>Se descuentan <b>{plan.stock.reduce((n,p)=>n+p.grossBuy-p.buy,0)} unidades</b> de la compra sugerida por pedidos en tránsito.</p>
          <small>Preferencias guardadas en este navegador. {plan.inferred>0 && (plan.inferred===1?'Una orden reconstruida':plan.inferred+' órdenes reconstruidas')+' con los vínculos actuales.'} Solo se listan piezas con consumo.</small>
        </>}
        {section==='abc' && <>
          <h3>Participación en las ventas</h3>
          <div className="mp-abc" aria-label="Distribución de ingresos por clase">{shares.map(r=>
            <span className={'mp-'+r.grade} key={r.grade} style={{width:r.share+'%'}}/>)}</div>
          <div className="mc-actions">{shares.map(r=><b key={r.grade}><Tag color={r.grade==='A'?'cyan':r.grade==='B'?'blue':'gold'}>{r.grade}</Tag>{percent(r.share)} · {r.count} {r.count===1?'publicación':'publicaciones'}</b>)}</div>
          <p>A reúne las mayores ventas hasta alcanzar el 80 %, B hasta el 95 % y C el resto. Se agrupan empates. El margen solo incluye órdenes de una publicación con costos completos.</p>
        </>}
        {section==='alerts' && <>
          <h3>Oportunidades y anomalías</h3>
          <p>Compara unidades con los {settings.days} días previos. Incluye pérdidas confirmadas, riesgos de stock y publicaciones con 30 o más visitas sin conversión en su última lectura reciente.</p>
        </>}
        <div className="mc-actions mc-tools">
          <Input allowClear placeholder="Buscar por nombre o código" aria-label="Buscar en el plan" value={query} onChange={e=>{search(e.target.value);show(10);}}/>
          <Select value={filter} aria-label="Filtrar el plan" options={filters[section].map(([value,label])=>({value,label}))} onChange={v=>{setFilter(v);show(10);}}/>
          <small>{count} {count===1?'resultado':'resultados'}</small>
        </div>
        {section==='stock' && stock.slice(0,limit).map(p=><div key={p.id} className="mp-row">
          <div><b>{p.name}</b><small>{p.sku ?? 'Sin SKU'} · {p.units} uds. consumidas{p.estimated?' · '+p.estimated+' estimadas':''}</small></div>
          <div><small>Stock</small>{p.stock} uds.</div>
          <div><small>Cobertura</small>{p.coverage?.toLocaleString('es-CO',{maximumFractionDigits:1})} días</div>
          <div><small>Punto de pedido</small>{p.trigger} uds.</div>
          <div><small>Pedir neto</small><b className={p.buy?'mc-positive':''}>{p.buy} uds.</b>
            {!!p.inbound && <small>{p.inbound} en plazo</small>}
            {!!p.delayed && <small>{p.delayed} atrasadas</small>}
            {!!p.later && <small>{p.later} posteriores</small>}</div>
          <div><small>Inversión</small>{p.amount==null?'Falta costo':money(p.amount)}</div>
        </div>)}
        {section==='abc' && items.slice(0,limit).map(r=><div key={r.itemId} className="mp-row">
          <div><b>{r.grade} · {r.name}</b><small>{r.itemId} · {r.confirmed}/{r.orders} con margen{r.unassigned?' · '+r.unassigned+' sin asignar':''}</small></div>
          <div><small>Ventas</small>{r.unassigned===r.orders && r.orders?'Pendiente':money(r.gross)}</div>
          <div><small>Participación</small>{percent(r.share)}</div>
          <div><small>Uds. / previas</small>{r.units} / {r.prior}</div>
          <div><small>Margen</small>{percent(r.covered?100*r.contribution/r.covered:null)}</div>
          {linked.has(r.itemId) && <Button onClick={()=>pricing(r.itemId)}>Cotizar</Button>}
        </div>)}
        {section==='alerts' && alerts.slice(0,limit).map((s,i)=>{
          const product=listings.find(p=>s.itemId && p.meliItemId===s.itemId);
          return <div key={i} className="mc-line"><span><Tag color={s.priority===1?'red':s.priority===2?'orange':'blue'}>{s.kind}</Tag>
            <b>{s.title}</b><small>{s.reason} {s.action}</small></span>
            {s.purchaseId && <Button onClick={()=>showPurchase(s.purchaseId)}>Ver pedido</Button>}
            {s.itemId && inventory.has(s.itemId) && <Button onClick={()=>showHistory(s.itemId!)}>Historial</Button>}
            {s.itemId && linked.has(s.itemId) && <Button onClick={()=>pricing(s.itemId!)}>Cotizar</Button>}
            {product && <Button onClick={()=>openSheet('product:'+product.productId)}>Ver ficha</Button>}
          </div>;
        })}
        {!count && <div className="mc-empty">Sin resultados para este período y filtro.</div>}
        {count>limit && <Button onClick={()=>show(limit+20)}>Mostrar más · {limit} de {count}</Button>}
      </section>}
  </div>;
}
