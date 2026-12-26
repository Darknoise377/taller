import type { StockSummary } from './stockHistory';
import type { Plan } from './planning';

export const portfolioGroups = {
  grow:{label:'Se vende y deja',action:'No lo dejes agotar y muéstralo más.'},
  improve:{label:'Se vende pero deja poco',action:'Revisa el costo, el envío y el precio antes de vender más.'},
  explore:{label:'Deja pero se vende poco',action:'Revisa las visitas, la ficha y las motos compatibles.'},
  limit:{label:'Se vende poco y deja poco',action:'No compres de más. Revisa el precio y el proveedor.'},
  partial:{label:'Faltan datos',action:'Completa los costos de sus ventas.'},
  stock:{label:'Falta el promedio',action:'Mira sus unidades por día o escribe cuántas sueles tener.'},
  idle:{label:'Sin ventas',action:'Revisa si está activo, si quedan unidades y si tiene visitas.'},
};
/** Where the usual number of units comes from. */
export const averageSources:Record<string,string>={Automático:'Según las horas anotadas',Manual:'Lo escribiste tú',Pendiente:'Falta anotar horas'};
export type Group = keyof typeof portfolioGroups;
export type Goals = {margin:number; pace:number; turns:number; mode:'pace'|'rotation'};
export const initialGoals:Goals={margin:10,pace:5,turns:1,mode:'pace'};

// Velocity is normalized to 30 days. Current stock is not an average inventory balance.
export function portfolio(plan:Plan,days:number,goals:Goals,averages:Record<string,number>={},inventory=new Map<string,StockSummary>()) {
  return plan.ranking.map(r=>{
    const pace=r.units*30/days;
    const covered=r.covered>0 && r.confirmed===r.orders && !r.unassigned;
    const margin=covered ? r.contribution*100/r.covered : null;
    const key=plan.window.start+'-'+plan.window.end+'-'+r.itemId;
    const value=averages[key];
    const history=inventory.get(r.itemId);
    const automatic=history?.average??null;
    const manual=Number.isFinite(value) && value>0 ? value : null;
    const average=automatic??manual;
    const source=automatic!=null?'Automático':manual!=null?'Manual':'Pendiente';
    const rotation=average!=null && average>0 ? r.units/average : null;
    const fast=goals.mode==='rotation' ? rotation!=null && rotation>=goals.turns : r.units*30>=goals.pace*days;
    const enough=margin!=null && margin>=goals.margin;
    const group:Group=!r.units ? 'idle' : margin==null ? 'partial' :
      goals.mode==='rotation' && rotation==null ? 'stock' :
      fast ? (enough?'grow':'improve') : (enough?'explore':'limit');
    return {...r,pace,margin,group,key,average,rotation,source,history,...portfolioGroups[group]};
  });
}
