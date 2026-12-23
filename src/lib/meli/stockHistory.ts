import { DAY } from './analytics';
import { planWindow, type Plan, type Signal } from './planning';

export const hourMs = DAY / 24;

export function localSlot(now:number) {
  const day = planWindow(now,1).end;
  return {day,hour:Math.floor((now-day)/hourMs),date:new Date(day).toISOString().slice(0,10)};
}

export type DailyStock = {
  day:number; count:number; sum:number; zeros:number; min:number; max:number;
};
export type StockSeries = {itemId:string; days:DailyStock[]; changed:boolean};
export type StockHistory = {start:number;end:number;latest:number|null;current:number;series:StockSeries[]};
export type StockSummary = {
  observed:number; expected:number; days:DailyStock[]; zeros:number; completeDays:number;
  average:number|null; changed:boolean;
};

export function dailyStock(day:number, readings:unknown):DailyStock|null {
  if (!readings || typeof readings!=='object' || Array.isArray(readings)) return null;
  const values:number[]=[];
  for (const [hour,stock] of Object.entries(readings)) {
    if (!/^(?:[0-9]|1[0-9]|2[0-3])$/.test(hour) || !Number.isSafeInteger(stock) || stock<0) return null;
    values.push(stock);
  }
  if (!values.length) return null;
  return {day,count:values.length,sum:values.reduce((n,v)=>n+v,0),zeros:values.filter(v=>v===0).length,
    min:Math.min(...values),max:Math.max(...values)};
}

export function inventoryStats(history:StockHistory|undefined,window:{start:number;end:number}) {
  const results=new Map<string,StockSummary>();
  if (!history || window.start!==history.start || window.end!==history.end) return results;
  const expected=(window.end-window.start)/hourMs;
  for (const entry of history.series) {
    const dates=new Map<number,DailyStock>();
    for (const d of entry.days) {
      if (d.day>=window.start && d.day<window.end && (d.day-window.start)%DAY===0 &&
          d.count>0 && d.count<=24) dates.set(d.day,d);
    }
    const days=Array.from(dates.values()).sort((a,b)=>a.day-b.day);
    if (!days.length) continue;
    const observed=days.reduce((n,d)=>n+d.count,0);
    const zeros=days.reduce((n,d)=>n+d.zeros,0);
    const completeDays=days.filter(d=>d.count===24).length;
    // Never substitute today's balance, zero, or an incomplete day's mean for a missing hour.
    const average=expected>0 && observed===expected && !entry.changed
      ? days.reduce((n,d)=>n+d.sum,0)/expected : null;
    results.set(entry.itemId,{observed,expected,completeDays,average,zeros,days,changed:entry.changed});
  }
  return results;
}

export function withStockSignals(plan:Plan, stats:Map<string,StockSummary>):Plan {
  const extra:Signal[]=[];
  for (const row of plan.ranking) {
    const s=stats.get(row.itemId);
    if (!s) continue;
    if (s.changed) extra.push({kind:'Datos',priority:2,title:row.name,itemId:row.itemId,
      reason:'Cambió el vínculo o la composición del combo durante el período.',
      action:'Comprueba el historial antes de comparar su rotación.'});
    if (s.zeros>0 && row.units>0) extra.push({kind:'Reposición',priority:2,title:row.name,itemId:row.itemId,
      reason:s.zeros+' de '+s.observed+' lecturas sin stock local en una publicación con ventas.',
      action:'Verifica los días con faltantes. Las ventas pueden subestimar la demanda.'});
  }
  return extra.length ? {...plan,signals:[...plan.signals,...extra].sort((a,b)=>a.priority-b.priority)} : plan;
}
