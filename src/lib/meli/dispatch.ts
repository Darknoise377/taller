import type { MeliShipmentResponse } from './client';

export const dispatchBatch=6;
export type DispatchStage='prepare'|'transit'|'delivered'|'issues'|'full'|'unknown';
export const dispatchLabels:Record<DispatchStage,string>={
  prepare:'Por despachar',transit:'En camino',delivered:'Entregados',issues:'Por revisar',full:'Los envía Mercado Libre',unknown:'Sin consultar',
};
export type DispatchOrder={
  id:string;stockState:string;status:string;refunded:boolean;shipmentId:string|null;
  packId?:string|null;date:string|null;lines:{title:string;itemId:string;variationId?:string|null;quantity:number|null}[];
};
export type DispatchReading={
  status:string|null;substatus:string|null;tracking:string|null;logistic:string|null;mode:string|null;
  checkedAt:number|null;attempted:number;deadline:number|null;
};
type Shipment=Pick<MeliShipmentResponse,'status'|'substatus'|'logistic_type'|'mode'>;
export const carrierSubstatuses=['picked_up','authorized_by_carrier','in_hub','in_transit','in_warehouse','shipped','out_for_delivery'];
export function inTransit(shipment:Shipment) {
  return shipment.status==='shipped' || (shipment.status==='ready_to_ship' && carrierSubstatuses.includes(shipment.substatus??''));
}
export function printableShipment(shipment:Shipment) {
  return shipment.mode==='me2' && !!shipment.logistic_type && shipment.logistic_type!=='fulfillment' &&
    shipment.status==='ready_to_ship' && ['printed','ready_to_print'].includes(shipment.substatus??'');
}
export function beforeHandoff(shipment:Shipment) {
  if (shipment.logistic_type==='fulfillment' || !shipment.logistic_type || inTransit(shipment)) return false;
  if (shipment.status==='ready_to_ship') return printableShipment(shipment);
  return ['handling','pending'].includes(shipment.status) &&
    (!shipment.substatus || ['waiting_for_label_generation','invoice_pending','manufacturing'].includes(shipment.substatus));
}
export function needsDeadline(shipment:Shipment) {
  return shipment.logistic_type!=='fulfillment' && !inTransit(shipment) &&
    ['pending','handling','ready_to_ship'].includes(shipment.status);
}
export function validDeadline(value?:string|null) {
  if (!value || !/(Z|[+-]\d\d:\d\d)$/.test(value)) return null;
  const timestamp=Date.parse(value);
  return Number.isFinite(timestamp)?timestamp:null;
}

export function orderProblem(orders:DispatchOrder[]) {
  if (orders.some(o=>o.stockState==='review_return')) return 'Hay una devolución por recibir';
  if (orders.some(o=>o.refunded || o.status!=='paid')) return 'La venta se canceló o se devolvió dinero';
  if (orders.some(o=>o.stockState==='shortage')) return 'En la tienda no hay unidades suficientes';
  if (orders.some(o=>o.stockState==='unmapped')) return 'Una publicación no está unida a su repuesto';
  if (orders.some(o=>!['counted','debited','historical','legacy'].includes(o.stockState))) return 'Sus unidades todavía no se descuentan de la tienda';
  if (orders.some(o=>!o.lines.length || o.lines.some(l=>!l.itemId || !l.quantity || l.quantity<1 || !Number.isSafeInteger(l.quantity)))) return 'No se sabe qué se vendió';
  return null;
}
export function classifyShipment(orders:DispatchOrder[],reading?:DispatchReading):{stage:DispatchStage;reason:string} {
  const problem=orderProblem(orders);
  if (problem) return {stage:'issues',reason:problem};
  if (!orders[0]?.shipmentId) return {stage:'issues',reason:'Sin envío de Mercado Libre. La entrega se acuerda con el comprador'};
  if (!reading?.checkedAt || !reading.status || reading.attempted>reading.checkedAt)
    return {stage:'unknown',reason:reading?'No pudimos consultarlo. Intenta otra vez':'Todavía no se consulta en Mercado Libre'};
  const {status,substatus,logistic}=reading;
  if (['cancelled','not_delivered','returned'].includes(status) ||
      ['returning_to_sender','returned_to_sender','lost','damaged'].includes(substatus??''))
    return {stage:'issues',reason:status==='cancelled'?'El envío se canceló':'No se pudo entregar o viene de vuelta'};
  if (status==='delivered') return {stage:'delivered',reason:'El comprador ya lo recibió'};
  if (inTransit({status,substatus:substatus??undefined})) return {stage:'transit',reason:'Ya lo tiene el transportador'};
  if (logistic==='fulfillment') return {stage:'full',reason:'Mercado Libre lo empaca y lo envía'};
  if (!logistic) return {stage:'issues',reason:'Mercado Libre no dijo cómo se entrega'};
  if (['handling','pending','ready_to_ship'].includes(status))
    return {stage:'prepare',reason:substatus==='printed'?'La etiqueta ya se imprimió':substatus==='ready_to_print'?'La etiqueta está lista':'La etiqueta todavía no está'};
  return {stage:'issues',reason:'Mira cómo está en Mercado Libre'};
}
export const bogotaDay=(n:number)=>new Date(n-18000000).toISOString().slice(0,10);
export function dispatchRows(orders:DispatchOrder[],readings:Record<string,DispatchReading>,now:number) {
  const groups=new Map<string,DispatchOrder[]>();
  for (const order of orders) {
    const key=order.shipmentId??'order-'+order.id;
    const group=groups.get(key)??[];
    group.push(order);groups.set(key,group);
  }
  return Array.from(groups,([key,orders])=>{
    const shipmentId=orders[0].shipmentId;
    const reading=shipmentId?readings[shipmentId]:undefined;
    const {stage,reason}=classifyShipment(orders,reading);
    const deadline=stage==='prepare'?reading?.deadline??null:null;
    const late=deadline!=null && deadline<now;
    const today=deadline!=null && !late && bogotaDay(deadline)===bogotaDay(now);
    const canPrint=stage==='prepare' && !!reading && printableShipment({status:reading.status??'',
      substatus:reading.substatus??undefined,logistic_type:reading.logistic??undefined,mode:reading.mode??undefined});
    const priority=late?0:today?1:stage==='issues'?2:stage==='prepare'?3:stage==='unknown'?4:5;
    return {key,shipmentId,orders,reading,stage,reason,deadline,late,today,canPrint,priority};
  }).sort((a,b)=>a.priority-b.priority || (a.deadline??Infinity)-(b.deadline??Infinity));
}
export type DispatchData={orders:DispatchOrder[];readings:Record<string,DispatchReading>;omitted:number};
