'use client';

import { useEffect, useState, type ChangeEvent, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { track } from '@vercel/analytics';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowUturnLeftIcon, LockClosedIcon } from '@heroicons/react/24/outline';
import ShippingPromo from '@/components/ShippingPromo';
import { estimateShippingWithConfig } from '@/config/shippingRates';
import { useCustomerAuth } from '@/context/CustomerAuthContext';
import colombia from '@/data/colombia.json';
import { useCart } from '@/hooks/useCart';
import { useShippingConfig } from '@/hooks/useShippingConfig';
import { promotionDiscount } from '@/lib/cart/lines';
import { readableName, shortName } from '@/lib/catalog/partName';
import { whatsapp } from '@/lib/store/contact';
import { countStep } from '@/lib/store/visits';
import { orderService } from '@/services/orderService';
import type { PromotionCode, SellerCode } from '@/types/code';
import { formatCurrency } from '@/utils/formatCurrency';
import CheckoutHeader from './CheckoutHeader';

const EMPTY = { fullName: '', phone: '', email: '', state: '', city: '', address: '' };
type Delivery = typeof EMPTY;
type Code = { type: 'seller'; data: SellerCode } | { type: 'promotion'; data: PromotionCode };

/** What the buyer wrote, for when they go back to the store to change something and return. */
let written = EMPTY;

const DEPARTMENTS = colombia.map(({ departamento }) => departamento).sort((a, b) => a.localeCompare(b, 'es'));
const citiesOf = (department: string) => [...(colombia.find(({ departamento }) => departamento === department)?.ciudades ?? [])].sort((a, b) => a.localeCompare(b, 'es'));

const RING = 'focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]';
const INPUT = `block min-h-[50px] w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 disabled:bg-slate-100 disabled:text-slate-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:disabled:bg-slate-800 ${RING}`;
const LINK = `rounded font-semibold text-[#2E5FA7] underline underline-offset-2 dark:text-[#8FB6EA] ${RING}`;
const TITLE = 'text-xl font-bold tracking-tight text-[#0A2A66] dark:text-white';

function Field({ name, label, hint, children }: { name: keyof Delivery; label: string; hint?: string; children: ReactNode }) {
  return (
    <div>
      <label htmlFor={name} className="mb-1.5 block text-sm font-semibold">{label}</label>
      {children}
      {hint && <p id={`${name}-hint`} className="mt-1 text-sm text-slate-600 dark:text-slate-400">{hint}</p>}
    </div>
  );
}

function TextField({ name, label, hint, ...input }: { name: keyof Delivery; label: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <Field name={name} label={label} hint={hint}>
      <input id={name} name={name} required aria-describedby={hint && `${name}-hint`} className={INPUT} {...input} />
    </Field>
  );
}

function Row({ name, children }: { name: string; children: ReactNode }) {
  return <div className="flex justify-between gap-4"><dt>{name}</dt><dd className="text-right font-semibold tabular-nums">{children}</dd></div>;
}

/** Everything of a purchase in one page: who receives it, where, and what is paid. */
export default function CheckoutPage() {
  const router = useRouter();
  const { user } = useCustomerAuth();
  const { config } = useShippingConfig();
  const { items, comboItems, totalItems, cartTotal, comboTotal, clearCart, refreshCart, openCartModal, isCartLoaded } = useCart();

  const [delivery, setDelivery] = useState(written);
  const [changes, setChanges] = useState<string[] | null>(null);
  const [codeText, setCodeText] = useState('');
  const [code, setCode] = useState<Code | null>(null);
  const [codeNote, setCodeNote] = useState('');
  const [checkingCode, setCheckingCode] = useState(false);
  const [problem, setProblem] = useState('');
  const [sending, setSending] = useState(false);
  const [placed, setPlaced] = useState(false);
  const empty = items.length === 0 && comboItems.length === 0;

  useEffect(() => { written = delivery; }, [delivery]);

  // A cart can be days old: the order charges the prices of now, so those are the ones to show.
  useEffect(() => {
    if (!isCartLoaded) return;
    refreshCart().catch(() => []).then((notes) => setChanges((known) => notes.length ? notes : known ?? []));
  }, [isCartLoaded, refreshCart]);

  useEffect(() => { if (isCartLoaded && !empty) countStep('checkout'); }, [isCartLoaded, empty]);

  // Without anything to pay there is nothing to do here, unless a part has just been sold out: the page says so.
  useEffect(() => {
    if (empty && changes?.length === 0 && !placed) router.replace('/products');
  }, [empty, changes, placed, router]);

  useEffect(() => {
    if (!user) return;
    fetch('/api/cuenta/profile').then((response) => response.ok ? response.json() : null).then((saved) => {
      if (!saved) return;
      setDelivery((now) => {
        const state = now.state || (DEPARTMENTS.includes(saved.department) ? saved.department : '');
        return {
          fullName: now.fullName || saved.name || '',
          phone: now.phone || saved.phone || '',
          email: now.email || saved.email || '',
          state,
          city: now.city || (citiesOf(state).includes(saved.city) ? saved.city : ''),
          address: now.address || saved.address || '',
        };
      });
    }).catch(() => {});
  }, [user]);

  const write = ({ target: { name, value } }: ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setDelivery((now) => ({ ...now, ...(name === 'state' && { city: '' }), [name]: value }));

  const subtotal = cartTotal + comboTotal;
  const shipping = estimateShippingWithConfig(delivery.state, 'WOMPI', subtotal, config);
  const shippingKnown = shipping.isFreeBase || shipping.regionLabel !== null;
  const discount = code?.type === 'promotion' ? promotionDiscount(code.data, items, comboTotal) : 0;
  const total = subtotal - discount + (shippingKnown ? shipping.total : 0);
  const units = `${totalItems} ${totalItems === 1 ? 'producto' : 'productos'}`;

  const applyCode = async () => {
    if (!codeText.trim() || checkingCode) return;
    setCheckingCode(true);
    setCodeNote('');
    try {
      const parts = JSON.stringify(items.map(({ product }) => ({ id: product.id, category: product.category })));
      const response = await fetch(`/api/codes/validate?code=${encodeURIComponent(codeText.trim())}&items=${encodeURIComponent(parts)}`);
      const answer = await response.json();
      if (!response.ok) throw new Error(answer.error || 'Ese código no es válido.');
      setCode(answer);
      setProblem('');
    } catch (failure) {
      setCodeNote(failure instanceof Error ? failure.message : 'No se pudo revisar el código. Intenta de nuevo.');
    } finally {
      setCheckingCode(false);
    }
  };
  const removeCode = () => { setCode(null); setCodeText(''); setCodeNote(''); };

  const placeOrder = async (event: FormEvent) => {
    event.preventDefault();
    if (sending) return;
    if (codeText.trim() && !code) return setProblem('Toca «Aplicar» para usar tu código, o bórralo para pagar sin él.');
    if (!shippingKnown) return setProblem(`Todavía no tenemos tarifa para ${delivery.state}. Escríbenos por WhatsApp y te la damos.`);
    setProblem('');
    setSending(true);
    try {
      const order = await orderService.createOrder({
        total,
        paymentMethod: 'WOMPI',
        customerName: delivery.fullName.trim(),
        customerEmail: delivery.email.trim(),
        phone: delivery.phone.trim(),
        address: delivery.address.trim(),
        city: delivery.city,
        department: delivery.state,
        products: items.map(({ product, quantity }) => ({ productId: product.id, quantity })),
        combos: comboItems.map(({ combo, quantity }) => ({ comboId: combo.id, quantity })),
        sellerId: code?.type === 'seller' ? code.data.id : undefined,
        promoCodeApplied: code?.type === 'promotion' ? code.data.code : undefined,
      });
      track('pedido_web_registrado');
      setPlaced(true);
      clearCart();
      // The order already exists: going back from the payment must not lead to a form that would repeat it.
      window.location.replace(`/api/wompi/redirect?ref=${order.referenceCode}`);
    } catch (failure) {
      setProblem(failure instanceof Error ? failure.message : 'No se pudo registrar el pedido. Intenta de nuevo.');
      setSending(false);
      // Someone may have bought the last unit meanwhile: the summary says which one.
      const notes = await refreshCart().catch(() => []);
      if (notes.length) setChanges(notes);
    }
  };

  const lines = [
    ...items.map(({ product, quantity }) => ({ key: product.id, name: shortName(product.name), photo: product.imageUrl, quantity, amount: product.price * quantity })),
    ...comboItems.map(({ combo, quantity }) => ({ key: combo.id, name: readableName(combo.name), photo: combo.imageUrl, quantity, amount: combo.price * quantity })),
  ];
  const news = !!changes?.length && (
    <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
      <p className="font-bold">Tu carrito cambió desde la última vez</p>
      <ul className="mt-1 space-y-1">{changes.map((change) => <li key={change}>{change}</li>)}</ul>
    </div>
  );

  return (
    <div className="min-h-dvh bg-white text-slate-900 dark:bg-[#070617] dark:text-slate-100">
      <CheckoutHeader />

      {placed ? (
        <div role="status" className="mx-auto max-w-xl px-4 py-14">
          <h1 className="text-3xl font-extrabold tracking-tight text-[#0A2A66] dark:text-white">Tu pedido quedó registrado</h1>
          <p className="mt-3 text-lg">Abriendo la página segura de Wompi para que lo pagues…</p>
        </div>
      ) : isCartLoaded && empty ? (
        <div className="mx-auto max-w-xl space-y-6 px-4 py-14">
          <h1 className="text-3xl font-extrabold tracking-tight text-[#0A2A66] dark:text-white">Tu carrito está vacío</h1>
          {news}
          <Link href="/products" className={`inline-flex min-h-[52px] items-center rounded-xl bg-[#0A2A66] px-6 font-bold text-white hover:bg-[#123a85] dark:bg-[#2E5FA7] dark:hover:bg-[#3a6fbd] ${RING}`}>Ver los repuestos</Link>
        </div>
      ) : (
        <form onSubmit={placeOrder} className="mx-auto grid max-w-6xl gap-x-14 gap-y-10 px-4 py-8 sm:px-6 lg:grid-cols-[minmax(0,1fr)_26rem] lg:px-8 lg:py-12">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#0A2A66] dark:text-white">Finalizar compra</h1>
            {isCartLoaded && <p className="mt-2 text-slate-700 dark:text-slate-300 lg:hidden">{`${units} por ${formatCurrency(subtotal)}${shipping.isFreeBase ? ', con envío gratis' : ''}.`}</p>}
            <section aria-labelledby="quien" className="mt-7">
              <h2 id="quien" className={TITLE}>¿Quién lo recibe?</h2>
              <div className="mt-4 grid gap-5 sm:grid-cols-2">
                <div className="sm:col-span-2"><TextField name="fullName" label="Nombre y apellido" autoComplete="name" value={delivery.fullName} onChange={write} /></div>
                <TextField name="phone" label="Celular" hint="Para avisarte del envío." type="tel" autoComplete="tel" pattern="(\D*\d){10,13}\D*" title="Escribe los 10 números de tu celular" value={delivery.phone} onChange={write} />
                <TextField name="email" label="Correo electrónico" hint="Ahí te llega la confirmación." type="email" autoComplete="email" value={delivery.email} onChange={write} />
              </div>
            </section>
            <section aria-labelledby="donde" className="mt-10">
              <h2 id="donde" className={TITLE}>¿A dónde lo enviamos?</h2>
              <div className="mt-4 grid gap-5 sm:grid-cols-2">
                <Field name="state" label="Departamento">
                  <select id="state" name="state" required autoComplete="address-level1" value={delivery.state} onChange={write} className={INPUT}>
                    <option value="">Elige el departamento</option>
                    {DEPARTMENTS.map((name) => <option key={name}>{name}</option>)}
                  </select>
                </Field>
                <Field name="city" label="Ciudad o municipio">
                  <select id="city" name="city" required autoComplete="address-level2" disabled={!delivery.state} value={delivery.city} onChange={write} className={INPUT}>
                    <option value="">{delivery.state ? 'Elige el municipio' : 'Primero el departamento'}</option>
                    {citiesOf(delivery.state).map((name) => <option key={name}>{name}</option>)}
                  </select>
                </Field>
                <div className="sm:col-span-2"><TextField name="address" label="Dirección" hint="Con el barrio, y el apartamento o la finca si hace falta." placeholder="Calle 27 #14-29, barrio Centro" autoComplete="address-line1" maxLength={500} value={delivery.address} onChange={write} /></div>
              </div>
            </section>
          </div>

          <section aria-labelledby="pedido" className="h-fit space-y-5 rounded-2xl border border-slate-200 bg-slate-50 p-5 dark:border-slate-700 dark:bg-[#0b1220] lg:sticky lg:top-6">
            <div className="flex items-center justify-between gap-4">
              <h2 id="pedido" className={TITLE}>Tu pedido</h2>
              <button type="button" onClick={() => { openCartModal(); router.push('/products'); }} className={`min-h-[44px] text-sm ${LINK}`}>Cambiar</button>
            </div>
            {news}
            <ul className="divide-y divide-slate-200 dark:divide-slate-700">
              {lines.map(({ key, name, photo, quantity, amount }) => (
                <li key={key} className="flex items-center gap-3 py-3 first:pt-0">
                  <div className="relative size-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800">
                    {photo && <Image src={photo} alt="" fill sizes="56px" unoptimized={photo.startsWith('data:')} className="object-cover" />}
                  </div>
                  <p className="min-w-0 flex-1 text-sm leading-snug">
                    <span className="line-clamp-2 font-semibold">{name}</span>{' '}
                    <span className="text-slate-600 dark:text-slate-400">{quantity} {quantity === 1 ? 'unidad' : 'unidades'}</span>
                  </p>
                  <p className="text-sm font-bold tabular-nums">{formatCurrency(amount)}</p>
                </li>
              ))}
            </ul>
            {!isCartLoaded && <p className="text-sm">Abriendo tu carrito…</p>}

            <ShippingPromo subtotal={subtotal} />

            <details className="border-t border-slate-200 pt-1 text-sm dark:border-slate-700">
              <summary className={`flex min-h-[44px] cursor-pointer items-center [&::-webkit-details-marker]:hidden ${LINK}`}>¿Tienes un código?</summary>
              <div className="flex gap-2 pt-1">
                <input
                  id="promo-code" aria-label="Código de descuento o de vendedor" autoComplete="off" autoCapitalize="characters" value={codeText} disabled={!!code}
                  onChange={(event) => { setCodeText(event.target.value.toUpperCase()); setCodeNote(''); setProblem(''); }}
                  onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); applyCode(); } }}
                  className={INPUT}
                />
                <button type="button" onClick={code ? removeCode : applyCode} className={`shrink-0 rounded-xl border border-slate-300 bg-white px-4 font-bold hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:hover:bg-slate-800 ${RING}`}>
                  {code ? 'Quitar' : checkingCode ? 'Revisando…' : 'Aplicar'}
                </button>
              </div>
              <p aria-live="polite" className={`pt-2 font-semibold ${code ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'}`}>
                {code?.type === 'seller' && `Tu compra queda a nombre del vendedor ${code.data.name}.`}
                {code?.type === 'promotion' && (discount > 0 ? `Código aplicado: ${code.data.discount}% menos.` : 'Este código no rebaja ninguno de tus repuestos.')}
                {codeNote}
              </p>
            </details>

            <dl className="space-y-2 border-t border-slate-200 pt-4 text-sm dark:border-slate-700">
              <Row name={units}>{formatCurrency(subtotal)}</Row>
              {discount > 0 && <Row name="Descuento">−{formatCurrency(discount)}</Row>}
              <Row name="Envío">{shipping.isFreeBase ? 'Gratis' : !delivery.state ? 'Elige el departamento' : shippingKnown ? formatCurrency(shipping.total) : 'Por confirmar'}</Row>
              <div className="flex items-baseline justify-between gap-4 pt-2">
                <dt className="text-base font-bold">{shippingKnown ? 'Total' : 'Total sin el envío'}</dt>{' '}
                <dd className="text-2xl font-extrabold tabular-nums text-[#0A2A66] dark:text-white">{formatCurrency(total)}</dd>
              </div>
            </dl>

            <div>
              {problem && <p role="alert" className="mb-3 rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800 dark:bg-red-950 dark:text-red-200">{problem}</p>}
              <button type="submit" disabled={sending || !isCartLoaded} className={`min-h-[56px] w-full rounded-xl bg-[#0A2A66] px-6 text-lg font-bold text-white transition hover:bg-[#123a85] active:scale-[0.98] disabled:cursor-wait disabled:opacity-70 dark:bg-[#2E5FA7] dark:hover:bg-[#3a6fbd] ${RING}`}>
                {sending ? 'Registrando tu pedido…' : shippingKnown ? `Pagar ${formatCurrency(total)}` : 'Ir a pagar'}
              </button>
              <p className="mt-2 text-center text-sm text-slate-600 dark:text-slate-400">Al pulsar el botón apartamos tus productos durante una hora para que termines el pago.</p>
            </div>

            <ul className="space-y-2.5 border-t border-slate-200 pt-4 text-sm dark:border-slate-700">
              <li className="flex gap-2.5"><LockClosedIcon aria-hidden="true" className="size-5 shrink-0 text-[#2E5FA7] dark:text-[#8FB6EA]" />Pagas en la página segura de Wompi, con tarjeta, PSE o Nequi.</li>
              <li className="flex gap-2.5"><ArrowUturnLeftIcon aria-hidden="true" className="size-5 shrink-0 text-[#2E5FA7] dark:text-[#8FB6EA]" />Tienes 5 días hábiles para devolverlo, y garantía legal.</li>
            </ul>
            <p className="text-sm">
              ¿Tienes una duda? <a href={whatsapp('Hola, estoy por pagar un pedido en la página y tengo una duda.')} target="_blank" rel="noopener noreferrer" className={LINK}>Escríbenos por WhatsApp</a>
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Al pagar aceptas los <Link href="/terms" target="_blank" className="underline">términos de la tienda</Link> y el <Link href="/privacy" target="_blank" className="underline">tratamiento de tus datos</Link> para enviarte el pedido.
            </p>
          </section>
        </form>
      )}
    </div>
  );
}
