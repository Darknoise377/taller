'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Copy, MessageCircle } from 'lucide-react';
import { shortName } from '@/lib/catalog/partName';
import type { CatalogueItem } from '@/lib/panel/catalogue';
import { chatWith } from '@/lib/panel/orders';
import { formatCurrency } from '@/utils/formatCurrency';
import { Pesos, Units } from '../ui/inputs';
import PartPicker from '../ui/PartPicker';
import { Field, FIELD, LINK, Outcome, Photo, PRIMARY, SECONDARY } from '../ui/kit';
import { askPanel, useAction } from '../ui/usePanelData';

interface Ready { paymentUrl: string; orderId: number; total: number; waMessage: string; customerPhone: string }

function Charge({ part, onOther }: { part: CatalogueItem; onOther: () => void }) {
  const [price, setPrice] = useState<number | null>(part.price), [units, setUnits] = useState<number | null>(1), [shipping, setShipping] = useState<number | null>(null), [ready, setReady] = useState<Ready>();
  const creating = useAction(), copying = useAction(), total = (price ?? 0) * (units ?? 0) + (shipping ?? 0);

  const create = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { customerName, customerPhone, customerEmail, notes } = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    void creating.run(async () => {
      setReady(await askPanel<Ready>('/api/admin/payments/create-link', { method: 'POST', body: JSON.stringify({ productId: part.id, unitPrice: price, quantity: units, shippingCost: shipping ?? 0, customerName, customerPhone, customerEmail, notes }) }));
    });
  };

  const chosen = (
    <div className="flex items-center gap-3 rounded-xl bg-(--faint) p-3">
      <Photo src={part.imageUrl} className="size-12" />
      <p className="min-w-0 flex-1"><span className="line-clamp-2 font-medium">{shortName(part.name, 90)}</span></p>
      {!ready && <button type="button" onClick={onOther} className={`${LINK} min-h-11 shrink-0`}>Cambiar</button>}
    </div>
  );

  if (ready) return (
    <div role="status" className="grid gap-4 pb-6 pt-1 text-sm">
      {chosen}
      <p className="text-lg font-semibold">El enlace por {formatCurrency(ready.total)} está listo</p>
      <a href={ready.customerPhone ? chatWith(ready.customerPhone, ready.waMessage) : `https://wa.me/?text=${encodeURIComponent(ready.waMessage)}`} target="_blank" rel="noopener" className={PRIMARY}><MessageCircle aria-hidden="true" className="size-4" />Enviarlo por WhatsApp</a>
      <div>
        <Field label="Enlace"><input readOnly value={ready.paymentUrl} onFocus={({ target }) => target.select()} className={FIELD} /></Field>
        <button type="button" onClick={() => void copying.run(async () => {
          try { await navigator.clipboard.writeText(ready.paymentUrl); } catch { throw new Error('El navegador no dejó copiarlo. Tócalo y cópialo tú.'); }
          return 'Enlace copiado.';
        })} className={`${SECONDARY} mt-2`}><Copy aria-hidden="true" className="size-4" />Copiar el enlace</button>
        <Outcome problem={copying.problem} done={copying.done} />
      </div>
      <p className="text-(--soft)">Quedó como el <Link href={`/admin/orders?pedido=${ready.orderId}`} className={LINK}>pedido {ready.orderId}</Link>, por cobrar. Cuando paguen, pasa solo a «Por despachar» y descuenta las unidades.</p>
      <button type="button" onClick={onOther} className={`${SECONDARY} justify-self-start`}>Cobrar otra cosa</button>
    </div>
  );

  return (
    <form onSubmit={create} className="grid gap-4 pb-6 pt-1 text-sm">
      {chosen}
      {part.stock <= 0 ? <p className="rounded-xl bg-(--warn-faint) px-3.5 py-2.5 font-medium text-(--warn)">En la tienda está agotado. Cóbralo solo si lo puedes conseguir.</p>
        : (units ?? 0) > part.stock && <p className="rounded-xl bg-(--warn-faint) px-3.5 py-2.5 font-medium text-(--warn)">En la tienda {part.stock === 1 ? 'queda 1' : `quedan ${part.stock}`}.</p>}
      <div className="grid grid-cols-2 gap-x-3 gap-y-4">
        <Field label="Precio de cada uno" hint={price !== part.price ? `En la tienda: ${formatCurrency(part.price)}` : undefined}><Pesos value={price} onChange={setPrice} required /></Field>
        <Field label="Envío"><Pesos value={shipping} onChange={setShipping} placeholder="Sin envío" /></Field>
        <div className="col-span-2"><label htmlFor="cobro-unidades" className="mb-1 block font-medium">Unidades</label><Units id="cobro-unidades" what="las unidades" min={1} value={units} onChange={setUnits} required /></div>
      </div>
      <fieldset className="grid gap-4 border-t border-(--line) pt-4">
        <legend className="sr-only">Quién paga</legend>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Nombre"><input name="customerName" maxLength={80} autoComplete="off" className={FIELD} /></Field>
          <Field label="Celular"><input name="customerPhone" type="tel" maxLength={20} autoComplete="off" className={FIELD} /></Field>
        </div>
        <Field label="Correo" hint="Si lo escribes, le llega la confirmación del pago."><input name="customerEmail" type="email" maxLength={120} autoComplete="off" className={FIELD} /></Field>
        <Field label="Nota" hint="Para ti: dónde entregarlo, qué acordaron."><input name="notes" maxLength={200} autoComplete="off" className={FIELD} /></Field>
      </fieldset>
      <p className="flex items-baseline justify-between gap-4 border-t border-(--line) pt-4"><span className="font-medium">Total</span> <strong className="text-xl tabular-nums">{formatCurrency(total)}</strong></p>
      <div>
        <button type="submit" disabled={!price || !units || creating.busy} className={`${PRIMARY} w-full`}>{creating.busy ? 'Creando el enlace' : 'Crear el enlace'}</button>
        <Outcome problem={creating.problem} />
      </div>
    </form>
  );
}

/** Charging for a part that was agreed by chat or by phone. `asked` is the one that somebody already chose. */
export default function PaymentLink({ items, asked }: { items: CatalogueItem[]; asked: string }) {
  const [picked, pick] = useState(asked), part = items.find(({ id }) => id === picked);
  return part ? <Charge key={part.id} part={part} onOther={() => pick('')} /> : <div className="pb-6 pt-1"><PartPicker label="Qué vas a cobrar" items={items} onPick={({ id }) => pick(id)} /></div>;
}
