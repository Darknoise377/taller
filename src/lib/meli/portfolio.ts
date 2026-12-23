import type { StockSummary } from './stockHistory';
import type { Plan } from './planning';

export const portfolioGroups = {
  grow:{label:'Impulsar',action:'Mantener existencias y evaluar más exposición.'},
  improve:{label:'Revisar margen',action:'Revisar costos, flete y precio antes de aumentar el volumen.'},
  explore:{label:'Mejorar alcance',action:'Revisar visitas, ficha y compatibilidades.'},
  limit:{label:'Revisar compra',action:'Evitar sobreinventario y revisar precio y proveedor.'},
  partial:{label:'Faltan datos',action:'Conciliar costos, cargos y órdenes con varias publicaciones.'},
  stock:{label:'Sin rotación calculable',action:'Revisa el historial y el inventario promedio del período.'},
  idle:{label:'Sin ventas',action:'Comprobar disponibilidad, estado y visitas.'},
};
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
