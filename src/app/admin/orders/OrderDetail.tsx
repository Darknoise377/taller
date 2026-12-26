'use client';

import { useState, type FormEvent, type ReactNode } from 'react';
import { Copy, MessageCircle, Phone, Printer, TriangleAlert, Truck } from 'lucide-react';
import Link from 'next/link';
import { hasRole } from '@/config/adminMenu';
import { PaymentMethodLabels } from '@/constants/order';
import { accounts, chatWith, firstMessage, shippingText, stateOf, toCollect, toShip, type PanelOrder } from '@/lib/panel/orders';
import { timeWords } from '@/lib/panel/period';
import type { AdminRole } from '@/types/auth';
import { formatCurrency } from '@/utils/formatCurrency';
import { Ask, Field, FIELD, LINK, Outcome, Photo, Pill, PRIMARY, SECONDARY } from '../ui/kit';
import { useAction } from '../ui/usePanelData';
import { savePackingSlips } from './files';

export type OrderChanges = Partial<Record<'status' | 'trackingNumber' | 'trackingUrl' | 'customerName' | 'phone' | 'cedula' | 'address' | 'city' | 'department', string>>;
interface Props {
  order: PanelOrder;
  role: AdminRole;
  now: number;
  /** The address of the store, for the link to pay. */
  origin: string;
  onChange: (changes: OrderChanges) => Promise<PanelOrder>;
  onDelete: () => Promise<void>;
  /** Sends the emails to the buyer that did not go out. */
  onResend: () => Promise<void>;
}

const Part = ({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) => (
  <section className="border-t border-(--line) py-5">
    <header className="mb-2.5 flex items-baseline justify-between gap-4"><h3 className="font-semibold">{title}</h3>{action}</header>
    {children}
  </section>
);

function Chat({ order, origin, className = SECONDARY }: Pick<Props, 'order' | 'origin'> & { className?: string }) {
  const { phone } = order.customer;
  return phone && <a href={chatWith(phone, firstMessage(order, origin))} target="_blank" rel="noopener" className={className}><MessageCircle aria-hidden="true" className="size-4" />{order.status === 'SHIPPED' ? 'Avisarle por WhatsApp' : 'Escribirle por WhatsApp'}</a>;
}

/** The guide of the carrier. Saving it for the first time is sending the order. */
function Guide({ order, onChange, onSaved }: Pick<Props, 'order' | 'onChange'> & { onSaved?: () => void }) {
  const { busy, problem, run } = useAction(), sent = order.status === 'SHIPPED';
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const written = Object.fromEntries(new FormData(event.currentTarget)) as OrderChanges;
    void run(async () => { await onChange({ ...written, ...(!sent && { status: 'SHIPPED' }) }); onSaved?.(); });
  };
  return (
    <form onSubmit={save} className="grid gap-3">
      <Field label="Número de guía"><input name="trackingNumber" defaultValue={order.tracking.number ?? ''} maxLength={80} autoComplete="off" className={FIELD} /></Field>
      <Field label="Enlace para rastrearla" hint={sent ? undefined : 'Déjalos vacíos si lo entregas tú.'}><input name="trackingUrl" defaultValue={order.tracking.url ?? ''} maxLength={500} inputMode="url" autoComplete="off" className={FIELD} /></Field>
      <button type="submit" disabled={busy} className={PRIMARY}>{!sent && <Truck aria-hidden="true" className="size-4" />}{sent ? 'Guardar la guía' : 'Despachar'}</button>
      <Outcome problem={problem} />
    </form>
  );
}

const Warning = ({ children }: { children: ReactNode }) => <p className="flex gap-2.5 rounded-xl bg-(--bad-faint) p-3 text-sm font-medium text-(--bad)"><TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0" />{children}</p>;

/** What this order needs from the shop now. */
function NextStep({ order, origin, canManage, onChange, onResend }: Omit<Props, 'role' | 'now' | 'onDelete'> & { canManage: boolean }) {
  const paid = useAction(), resend = useAction(), print = useAction(), [correcting, correct] = useState(false);
  const { customer, status, total, tracking } = order, money = formatCurrency(total), send = toShip(order), wait = toCollect(order);
  return (
    <section aria-label="Qué sigue" className="mb-5 grid gap-3 rounded-2xl bg-(--faint) p-4">
      {order.unreserved && <Warning>Cuando entró el pago ya no quedaban unidades. Confirma que tienes el repuesto antes de prometer la entrega.</Warning>}
      {send && (
        <>
          <p className="text-sm">{status === 'PENDING' ? <>Se paga al recibirlo: cobra <strong>{money}</strong> cuando lo entregues.</> : <>Ya está pagado: <strong>{money}</strong>.</>} {customer.email ? 'Al despacharlo le llega un correo con la guía.' : 'No dejó correo, así que avísale tú.'}</p>
          {canManage && <Guide order={order} onChange={onChange} />}
          <button type="button" disabled={print.busy} onClick={() => void print.run(() => savePackingSlips([order]))} className={SECONDARY}><Printer aria-hidden="true" className="size-4" />Hoja para empacar</button>
          <Outcome problem={print.problem} />
        </>
      )}
      {wait && <p className="text-sm">Faltan por pagar <strong>{money}</strong>. {order.paymentMethod === 'WOMPI' && 'Si paga en línea, pasa solo a «Por despachar».'}</p>}
      {status === 'SHIPPED' && !correcting && (
        <p className="text-sm">
          {tracking.number ? <>Va con la guía <strong className="[overflow-wrap:anywhere]">{tracking.number}</strong>.</> : 'Salió sin número de guía.'}{' '}
          {tracking.url && <><a href={tracking.url} target="_blank" rel="noopener noreferrer" className={LINK}>Rastrearlo</a>{' '}</>}
          {canManage && <button type="button" onClick={() => correct(true)} className={LINK}>{tracking.number ? 'Corregir la guía' : 'Añadir la guía'}</button>}
        </p>
      )}
      {correcting && status === 'SHIPPED' && <Guide order={order} onChange={onChange} onSaved={() => correct(false)} />}
      {(status === 'CANCELLED' || status === 'DECLINED') && <p className="text-sm">{status === 'DECLINED' ? 'El pago fue rechazado.' : 'Se cerró sin venta.'} No tiene unidades apartadas.</p>}
      <Chat order={order} origin={origin} className={wait ? PRIMARY : SECONDARY} />
      {wait && canManage && <Ask label="Ya pagó" question={`¿Recibiste ${money} por otro medio? El pedido pasa a «Por despachar».`} yes="Sí, ya pagó" className={SECONDARY} onYes={() => paid.run(async () => { await onChange({ status: 'APPROVED' }); })} />}
      <Outcome {...paid} />
      {order.unsent && canManage && (
        <div className="text-sm">
          <p className="font-medium text-(--bad)">Un correo para el cliente no ha salido.</p>
          <button type="button" disabled={resend.busy} onClick={() => void resend.run(onResend)} className={LINK}>Enviarlo ahora</button>
          <Outcome {...resend} />
        </div>
      )}
    </section>
  );
}

function Customer({ order, canManage, onChange }: Pick<Props, 'order' | 'onChange'> & { canManage: boolean }) {
  const { customer, delivery, note, status } = order;
  const { busy, problem, done, run } = useAction(), [editing, edit] = useState(false);
  const before = { customerName: customer.name, phone: customer.phone ?? '', cedula: customer.document ?? '', address: delivery?.address ?? '', city: delivery?.city ?? '', department: delivery?.department ?? '' };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    // Only what was written: a payment link has data that nobody has given yet.
    const changes = Object.fromEntries([...new FormData(event.currentTarget)].filter(([name, value]) => String(value).trim() !== before[name as keyof typeof before])) as OrderChanges;
    void run(async () => { if (Object.keys(changes).length) await onChange(changes); edit(false); return 'Datos guardados.'; });
  };
  const input = (name: keyof typeof before, more: Record<string, unknown> = {}) => <input name={name} defaultValue={before[name]} maxLength={200} autoComplete="off" className={FIELD} {...more} />;
  if (editing) return (
    <Part title="Cliente y entrega">
      <form onSubmit={save} className="grid grid-cols-2 gap-3">
        <Field label="Nombre" className="col-span-2">{input('customerName', { required: true })}</Field>
        <Field label="Celular">{input('phone', { inputMode: 'tel', maxLength: 30 })}</Field>
        <Field label="Cédula">{input('cedula', { inputMode: 'numeric', maxLength: 30 })}</Field>
        <Field label="Dirección" className="col-span-2">{input('address', { maxLength: 500 })}</Field>
        <Field label="Ciudad">{input('city')}</Field>
        <Field label="Departamento">{input('department')}</Field>
        <button type="submit" disabled={busy} className={PRIMARY}>Guardar</button>
        <button type="button" onClick={() => edit(false)} className={SECONDARY}>Cancelar</button>
      </form>
      <Outcome problem={problem} />
    </Part>
  );
  return (
    <Part title="Cliente y entrega" action={canManage && status !== 'CANCELLED' && status !== 'DECLINED' && <button type="button" onClick={() => edit(true)} className={`text-sm ${LINK}`}>Editar</button>}>
      <div className="space-y-0.5 text-sm [overflow-wrap:anywhere]">
        <p className="font-medium">{customer.name}</p>
        {customer.phone ? <p><a href={`tel:${customer.phone.replace(/[^\d+]/g, '')}`} className={`inline-flex items-center gap-1.5 ${LINK}`}><Phone aria-hidden="true" className="size-3.5" />{customer.phone}</a></p> : <p className="text-(--soft)">Sin celular</p>}
        {customer.email && <p><a href={`mailto:${customer.email}`} className={LINK}>{customer.email}</a></p>}
        {customer.document && <p>C.C. {customer.document}</p>}
        {delivery ? <p className="pt-2">{delivery.address}<br />{[delivery.city, delivery.department].filter(Boolean).join(', ')}</p> : <p className="pt-2 text-(--soft)">La entrega se coordina con el cliente.</p>}
        {note && <p className="pt-2">Nota: {note}</p>}
      </div>
      <button type="button" onClick={() => void run(async () => { await navigator.clipboard.writeText(shippingText(order)).catch(() => { throw new Error('Tu navegador no dejó copiar los datos.'); }); return 'Datos copiados.'; })} className={`mt-3 ${SECONDARY}`}><Copy aria-hidden="true" className="size-4" />Copiar datos de envío</button>
      <Outcome problem={problem} done={done} />
    </Part>
  );
}

function Sold({ order }: Pick<Props, 'order'>) {
  const { goods, discount, shipping, total } = accounts(order);
  const line = (name: string, value: string, strong = false) => <div className={`flex justify-between gap-4 ${strong ? 'border-t border-(--line) pt-2 text-base font-semibold' : ''}`}><dt>{name}</dt> <dd className="tabular-nums">{value}</dd></div>;
  return (
    <Part title="Lo que pidió">
      <ul className="space-y-3">
        {order.lines.map(({ key, kind, id, name, imageUrl, units, price, contents }) => (
          <li key={key} className="flex items-center gap-3 text-sm">
            <Photo src={imageUrl} />
            <span className="min-w-0 flex-1">
              <Link href={kind === 'product' ? `/admin/products?edit=${id}` : `/admin/combos?combo=${id}`} className={`line-clamp-2 ${LINK} text-(--ink)!`}>{name}</Link>
              <span className="text-(--soft)">{units} × {formatCurrency(price)}</span>
              {contents && <span className="mt-0.5 block text-(--soft)">Cada uno lleva {contents.join(', ')}</span>}
            </span>{' '}
            <span className="font-medium tabular-nums">{formatCurrency(units * price)}</span>
          </li>
        ))}
      </ul>
      <dl className="mt-4 grid gap-1.5 border-t border-(--line) pt-3 text-sm">
        {line('Repuestos', formatCurrency(goods))}{' '}
        {discount > 0 && line(order.coupon ? `Descuento (${order.coupon})` : 'Descuento', `-${formatCurrency(discount)}`)}{' '}
        {line('Envío', shipping ? formatCurrency(shipping) : 'Sin costo')}{' '}
        {line('Total', formatCurrency(total), true)}
      </dl>
    </Part>
  );
}

/** Everything about an order, starting with what to do with it. */
export default function OrderDetail({ order, role, now, origin, onChange, onDelete, onResend }: Props) {
  const { label, tone } = stateOf(order), time = Date.parse(order.createdAt), canManage = hasRole(role, 'ADMIN'), closed = order.status === 'CANCELLED' || order.status === 'DECLINED';
  const end = useAction();
  return (
    <div className="pb-6">
      <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm"><Pill tone={tone}>{label}</Pill><span className="text-(--soft)">{timeWords(time, now)}, {PaymentMethodLabels[order.paymentMethod]}</span></p>
      <NextStep order={order} origin={origin} canManage={canManage} onChange={onChange} onResend={onResend} />
      <Customer order={order} canManage={canManage} onChange={onChange} />
      <Sold order={order} />
      <Part title="Registro">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm [overflow-wrap:anywhere] [&_dt]:text-(--soft)">
          <dt>Referencia</dt><dd>{order.reference}</dd>
          {order.transaction && <><dt>Pago en línea</dt><dd>{order.transaction}</dd></>}
          {order.seller && <><dt>Vendedor</dt><dd>{order.seller}</dd></>}
          {order.coupon && <><dt>Código</dt><dd>{order.coupon}</dd></>}
        </dl>
      </Part>
      {canManage && (order.status === 'PENDING' || order.status === 'APPROVED') && (
        <Ask label="Cancelar el pedido" yes="Sí, cancelarlo" onYes={() => end.run(async () => { await onChange({ status: 'CANCELLED' }); })}
          question={`Sus unidades vuelven a la tienda${order.customer.email ? ' y el cliente recibe un correo' : ''}. No se puede deshacer.${order.status === 'APPROVED' ? ' El dinero se devuelve aparte.' : ''}`} />
      )}
      {hasRole(role, 'SUPERADMIN') && closed && <Ask label="Eliminar el pedido" yes="Sí, eliminarlo" question="Se borra del todo, también de la cuenta del cliente. No se puede deshacer." onYes={() => end.run(onDelete)} />}
      <Outcome {...end} />
    </div>
  );
}
