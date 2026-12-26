'use client';

import { useMemo, useState } from 'react';
import { Alert, Button, Input, InputNumber, Select, Tag } from 'antd';
import { DownloadOutlined, ReloadOutlined } from '@ant-design/icons';
import type { ListingRow, MeliConfig, MeliOrderRow } from '../types';
import { paidSales } from '@/lib/meli/analytics';
import { buildPlan, defaults, gradeNames, signalNames, type Part, type Plan, type PlanSettings } from '@/lib/meli/planning';
import { readableName } from '@/lib/catalog/partName';
import { spanWords } from '@/lib/panel/period';
import { plural } from '../../ui/charts';
import { formatCurrency as money } from '@/utils/formatCurrency';
import { Choice } from '../../ui/kit';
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
import { message } from './notify';

const filters:Record<string,string[][]> = {
  stock:[['all','Todo lo que se vendió'],['buy','Por comprar'],['incoming','Ya pedidos'],['missing','Sin costo de compra'],['estimated','Con datos aproximados']],
  abc:[['all','Todos'],['A','Los más vendidos'],['B','Los del medio'],['C','Los menos vendidos'],['—','Sin ventas']],
  alerts:[['all','Todos los avisos'],...Object.entries(signalNames)],
};
const limits = {lead:[0,180],reserve:[0,90],cycle:[1,180]} as const;
const labels = {lead:'Tarda en llegar',reserve:'Reserva por si acaso',cycle:'Comprar para otros'};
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

/** What to buy and what it costs. With nothing to buy it says so, without zeros to read. */
export function PlanFacts({plan}:{plan:Plan}) {
  const parts=plan.stock.filter(p=>p.buy>0).length, urgent=plan.signals.filter(s=>s.priority===1).length;
  return <div className="mg-facts">
    <div><small>Por comprar</small><b>{plan.units?plural(plan.units,'unidad','unidades'):'Nada por ahora'}</b>
      <small>{plan.units?'De '+plural(parts,'repuesto','repuestos'):plan.orderCount?'Lo que tienes alcanza':'Sin ventas no hay con qué calcularlo'}</small></div>
    {plan.units>0 && <div><small>Te cuesta</small><b>{plan.missingCost && !plan.amount?'Falta el costo':money(plan.amount)}</b>
      <small>{plan.missingCost?'Falta el costo de '+plural(plan.missingCost,'repuesto','repuestos'):'Con los costos guardados'}</small></div>}
    <div><small>Vendido en esos días</small><b>{money(plan.gross+plan.excludedGross)}</b><small>{plural(plan.orderCount,'venta','ventas')} en Mercado Libre</small></div>
    <div><small>Avisos</small><b>{plan.signals.length || 'Ninguno'}</b>
      <small>{!plan.signals.length?'Nada por revisar':urgent?plural(urgent,'urgente','urgentes'):'Ninguno urgente'}</small></div>
  </div>;
}

/** One part that was sold: how long it lasts and whether to buy it now. */
export function StockRow({part:p}:{part:Plan['stock'][number]}) {
  const days=Math.floor(p.coverage ?? 0);
  return <div className="mp-row">
    <div><b>{readableName(p.name)}</b><small>{plural(p.units,'vendida','vendidas')}{p.sku?', referencia '+p.sku:''}</small></div>
    <div><small>{p.stock===1?'Te queda':'Te quedan'}</small>{p.stock}</div>
    <div><small>Te alcanza para</small>{days>365?'Más de un año':plural(days,'día','días')}</div>
    <div><small>Comprar cuando</small>{!p.trigger?'Se agote':p.trigger===1?'Quede 1':'Queden '+p.trigger}</div>
    <div><small>Comprar</small><b className={p.buy?'mc-positive':''}>{p.buy?plural(p.buy,'unidad','unidades'):'Nada por ahora'}</b>
      {!!p.inbound && <small>{p.inbound} en camino</small>}
      {!!p.delayed && <small>{p.delayed} de un pedido atrasado</small>}
      {!!p.later && <small>{p.later} llegan tarde</small>}</div>
    <div><small>Te cuesta</small>{!p.buy?'—':p.amount==null?'Falta el costo':money(p.amount)}</div>
  </div>;
}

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
  if (!connected) return <Alert type="info" message="Conecta Mercado Libre para preparar el plan." action={<Button onClick={openSettings}>Ajustes</Button>}/>;
  if (!data || !plan) return catalog.status;
  const wrongPeriod=history.data && history.data.end!==plan.window.end;
  const canQuote = config?.fixedCostMode==='operating' || config?.fixedCostMode==='shipping';
  const mix = section==='mix' ? portfolio(plan,settings.days,goals,averages,inventory) : [];
  const setAverage = (key:string,value:number|null)=>{
    const next={...averages};
    if (value==null) delete next[key];
    else next[key]=value;
    setAverages(next);
    try {localStorage.setItem('meli.averages.v1',JSON.stringify(next));} catch { /* Session only. */ }
  };
  const names = {stock:'Qué comprar',purchases:'Pedidos a proveedores',history:'Unidades por día',abc:'Lo más vendido',costs:'Costos por Excel',mix:'Qué deja más',alerts:'Avisos',price:'Cambiar un precio'};
  const showParts = ()=>document.getElementById('partes-del-plan')?.scrollIntoView({block:'start'});
  const switchTo = (key:string)=>{
    openPurchase(undefined);focusRotation(undefined);setSection(key); search(''); show(10); setFilter('all');
  };
  const showPurchase=(id?:string)=>{
    switchTo('purchases');openPurchase(id);showParts();
  };
  const showHistory = (id:string)=>{
    inspect(id);switchTo('history');showParts();
  };
  const pricing = (itemId:string)=>{
    select(itemId);switchTo('price');showParts();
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
  const onTheWay = plan.stock.reduce((n,p)=>n+p.grossBuy-p.buy,0);
  const shares = ['A','B','C'].map(grade=>{
    const rows=plan.ranking.filter(r=>r.grade===grade);
    return {grade,count:rows.length,share:rows.reduce((s,r)=>s+r.share,0)};
  });
  return <div className="meli-control mg-area mp-area">
    <div className="mc-heading">
      <div><h2>Plan de compras y precios</h2><small>Con lo vendido {spanWords(plan.window.start,plan.window.end-1)}. El día de hoy no se cuenta.</small></div>
      <div className="mc-actions">
        <Select aria-label="Días de ventas" value={settings.days} onChange={days=>update({...settings,days})}
          options={[7,30,90].map(value=>({value,label:'Últimos '+value+' días'}))}/>
        <Button icon={<ReloadOutlined/>} onClick={refreshAll}>Actualizar</Button>
        <Button icon={<DownloadOutlined/>} type="primary" disabled={history.loading || !!wrongPeriod} loading={exporting} onClick={async()=>{
          work(true);
          try {await exportPlan(plan,settings,goals,averages,inventory);} catch {message.error('No se pudo crear el Excel.');} finally {work(false);}
        }}>Descargar en Excel</Button>
      </div>
    </div>
    <PlanFacts plan={plan}/>
    {!!(plan.missingMovements || plan.excludedGross || plan.unknownGross || plan.undated) &&
      <Alert type="warning" showIcon message="A algunas ventas les falta un dato"
        description={[
          plan.missingMovements>0 && plural(plan.missingMovements,'venta no dice','ventas no dicen')+' qué repuestos salieron.',
          plan.excludedGross>0 && money(plan.excludedGross)+' no se pudieron repartir entre los repuestos.',
          plan.unknownGross>0 && plural(plan.unknownGross,'venta no tiene','ventas no tienen')+' valor.',
          plan.undated>0 && plural(plan.undated,'venta no tiene','ventas no tienen')+' fecha.',
        ].filter(Boolean).join(' ')}/>}
    <div id="partes-del-plan" className="scroll-mt-18 lg:scroll-mt-4"><Choice label="Sección del plan" value={section} onChange={switchTo}
      options={Object.entries(names).map(([value,label])=>({value,label}))}/></div>
    {wrongPeriod && <Alert type="warning" message="Empezó otro día. Actualiza para que las ventas y las unidades sean de los mismos días." action={<Button onClick={refreshAll}>Actualizar</Button>}/>}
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
      {!canQuote && <Alert type="warning" message="Antes de calcular precios, di en Ajustes qué cubre el costo fijo." action={<Button onClick={openSettings}>Ir a Ajustes</Button>}/>}
      <MeliReprice canQuote={canQuote} data={data} selected={selected} select={select} refresh={refreshAll}/>
    </> :
      <section>
        {section==='stock' && <>
          <div className="mc-heading"><h3>Qué comprar</h3><div className="mc-actions">
            <Button size="small" onClick={()=>showPurchase('new')}>Anotar un pedido</Button></div></div>
          <div className="mp-policy">
            {(Object.keys(limits) as (keyof typeof limits)[]).map(k=><label key={k}>{labels[k]}
              <InputNumber aria-label={labels[k]} min={limits[k][0]} max={limits[k][1]} precision={0} suffix="días" value={settings[k]}
                onChange={v=>{if(v!=null && Number.isInteger(v) && v>=limits[k][0] && v<=limits[k][1]) update({...settings,[k]:v});}}/>
            </label>)}
          </div>
          <p>Te avisa cuando un repuesto alcanza para {settings.lead+settings.reserve} días o menos, y propone comprar para {settings.lead+settings.reserve+settings.cycle}. Descuenta lo que ya pediste si llega a tiempo. Solo cuenta lo que se vende en Mercado Libre.</p>
          {plan.stock.some(p=>p.delayed || p.later) && <Alert type="warning" showIcon
            message="Hay pedidos atrasados o que llegan tarde. Míralos antes de volver a pedir."
            action={<Button onClick={()=>showPurchase()}>Ver los pedidos</Button>}/>}
          {onTheWay>0 && <p>Ya vienen en camino {plural(onTheWay,'unidad','unidades')} y no se vuelven a sugerir.</p>}
          <small>Solo salen los repuestos que se vendieron.{plan.inferred>0 && ' En '+plural(plan.inferred,'venta','ventas')+' se usó el repuesto que la publicación tiene hoy.'} Estos días quedan guardados en este navegador.
            {(Object.keys(limits) as (keyof typeof limits)[]).some(k=>settings[k]!==defaults[k]) && <Button size="small" type="link" onClick={()=>update({...defaults,days:settings.days})}>Volver a {defaults.lead}, {defaults.reserve} y {defaults.cycle} días</Button>}</small>
        </>}
        {section==='abc' && <>
          <h3>Lo más vendido</h3>
          <div className="mp-abc" aria-hidden="true">{shares.map(r=>
            <span className={'mp-'+r.grade} key={r.grade} style={{width:r.share+'%'}}/>)}</div>
          <div className="mc-actions">{shares.map(r=><span className={'mp-grade mp-key-'+r.grade} key={r.grade}><b>{filters.abc.find(([v])=>v===r.grade)![1]}</b> {percent(r.share)} de lo vendido, {plural(r.count,'publicación','publicaciones')}</span>)}</div>
          <p>Los más vendidos suman el 80 % de lo vendido, los del medio llegan al 95 % y los demás completan. La ganancia sale solo donde están todos los costos.</p>
        </>}
        {section==='alerts' && <>
          <h3>Avisos</h3>
          <p>Ventas que dejaron pérdida, repuestos por agotarse, cambios frente a los {settings.days} días anteriores y publicaciones con 30 visitas o más y ninguna venta.</p>
        </>}
        <div className="mc-actions mc-tools">
          <Input allowClear placeholder="Buscar por nombre o código" aria-label="Buscar en el plan" value={query} onChange={e=>{search(e.target.value);show(10);}}/>
          <Select value={filter} aria-label="Filtrar el plan" options={filters[section].map(([value,label])=>({value,label}))} onChange={v=>{setFilter(v);show(10);}}/>
          <small>{count} {count===1?'resultado':'resultados'}</small>
        </div>
        {section==='stock' && stock.slice(0,limit).map(p=><StockRow key={p.id} part={p}/>)}
        {section==='abc' && items.slice(0,limit).map(r=><div key={r.itemId} className="mp-row">
          <div><b>{readableName(r.name)}</b><small>{gradeNames[r.grade]}{r.unassigned?', '+plural(r.unassigned,'venta','ventas')+' sin repartir':''}</small></div>
          <div><small>Vendido</small>{r.unassigned===r.orders && r.orders?'Por confirmar':money(r.gross)}</div>
          <div><small>De todo lo vendido</small>{percent(r.share)}</div>
          <div><small>Unidades</small>{r.units}<small>Antes {r.prior}</small></div>
          <div><small>Ganancia sobre lo vendido</small>{r.covered?percent(100*r.contribution/r.covered):r.orders?'Falta el costo':'—'}
            {!!r.covered && r.confirmed<r.orders && <small>Con {r.confirmed} de {r.orders} ventas</small>}</div>
          {linked.has(r.itemId) && <Button onClick={()=>pricing(r.itemId)}>Cambiar el precio</Button>}
        </div>)}
        {section==='alerts' && alerts.slice(0,limit).map((s,i)=>{
          const product=listings.find(p=>s.itemId && p.meliItemId===s.itemId);
          return <div key={i} className="mc-line"><span><Tag color={s.priority===1?'red':s.priority===2?'orange':'blue'}>{signalNames[s.kind]}</Tag>
            <b>{s.purchaseId?s.title:readableName(s.title)}</b><small>{s.reason} {s.action}</small></span>
            {s.purchaseId && <Button onClick={()=>showPurchase(s.purchaseId)}>Ver pedido</Button>}
            {s.itemId && inventory.has(s.itemId) && <Button onClick={()=>showHistory(s.itemId!)}>Unidades por día</Button>}
            {s.itemId && linked.has(s.itemId) && <Button onClick={()=>pricing(s.itemId!)}>Cambiar el precio</Button>}
            {product && <Button onClick={()=>openSheet('product:'+product.productId)}>Ver la ficha</Button>}
          </div>;
        })}
        {!count && <div className="mc-empty">{query.trim() || filter!=='all'?'Nada coincide con lo que elegiste.':section==='alerts'?'No hay nada por revisar.':'No se vendió nada en estos días.'}</div>}
        {count>limit && <Button onClick={()=>show(limit+20)}>Mostrar más, van {limit} de {count}</Button>}
      </section>}
  </div>;
}
