"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import CartLine from "@/components/CartLine";
import Sheet from "@/components/Sheet";
import ShippingPromo from "@/components/ShippingPromo";
import ShippingQuote from "@/components/ShippingQuote";
import { useCart } from "@/hooks/useCart";
import { useShippingConfig } from "@/hooks/useShippingConfig";
import { readableName, shortName } from "@/lib/catalog/partName";
import { whatsapp } from "@/lib/store/contact";
import { formatCurrency } from "@/utils/formatCurrency";
import { isCheckoutPath } from "@/utils/routeUtils";

const FOCUS = "focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]";
const PRIMARY = `flex min-h-[52px] items-center justify-center rounded-xl bg-[#0A2A66] px-6 text-base font-bold text-white transition hover:bg-[#123a85] active:scale-[0.98] dark:bg-[#2E5FA7] dark:hover:bg-[#3a6fbd] ${FOCUS}`;
const SECONDARY = `inline-flex min-h-[44px] items-center rounded font-semibold text-[#2E5FA7] underline underline-offset-2 dark:text-[#8FB6EA] ${FOCUS}`;

/** What the visitor is about to buy, over the page they are in. */
export default function CartModal() {
  const atCheckout = isCheckoutPath(usePathname());
  const { items, comboItems, totalItems, cartTotal, comboTotal, isCartModalOpen, closeCartModal, updateItemQuantity, updateComboQuantity, clearCart } = useCart();
  const { freeShippingThreshold, isFreeShippingAll } = useShippingConfig();

  useEffect(() => { if (atCheckout) closeCartModal(); }, [atCheckout, closeCartModal]);
  if (!isCartModalOpen || atCheckout) return null;

  const subtotal = cartTotal + comboTotal;
  const freeShipping = isFreeShippingAll || subtotal >= freeShippingThreshold;
  const total = freeShipping ? 'Total' : 'Total sin el envío';
  const lines = [
    ...items.map(({ product, quantity }) => ({
      key: product.id, href: `/products/${product.slug ?? product.id}`, name: shortName(product.name), photo: product.imageUrl, detail: undefined,
      price: product.price, stock: product.stock, quantity, onChange: (units: number) => updateItemQuantity(product.id, units),
    })),
    ...comboItems.map(({ combo, quantity }) => ({
      key: combo.id, href: `/combos/${combo.slug}`, name: readableName(combo.name), photo: combo.imageUrl, detail: combo.surpriseGift ? 'Trae un regalo sorpresa' : undefined,
      price: combo.price, stock: combo.stock, quantity, onChange: (units: number) => updateComboQuantity(combo.id, units),
    })),
  ];

  if (!lines.length) {
    return (
      <Sheet side="right" title="Tu carrito" onClose={closeCartModal}>
        <div className="grid flex-1 content-center justify-items-center gap-5 pb-24 text-center">
          <p className="text-lg text-slate-700 dark:text-slate-300">Todavía no has añadido nada.</p>
          <Link href="/products" onClick={closeCartModal} className={PRIMARY}>Ver los repuestos</Link>
        </div>
      </Sheet>
    );
  }

  const order = [
    'Hola, quiero hacer este pedido:',
    ...lines.map(({ name, quantity }) => `${quantity} × ${name}`),
    `${total}: ${formatCurrency(subtotal)}`,
  ].join('\n');

  return (
    <Sheet side="right" title={`Tu carrito (${totalItems})`} onClose={closeCartModal}>
      <ul className="divide-y divide-slate-200 dark:divide-slate-700">
        {lines.map(({ key, ...line }) => <CartLine key={key} {...line} onOpen={closeCartModal} />)}
      </ul>
      <p className="pb-4 text-right text-sm"><button type="button" onClick={clearCart} className={`min-h-[44px] rounded text-slate-600 underline underline-offset-2 dark:text-slate-400 ${FOCUS}`}>Vaciar el carrito</button></p>

      <div className="sticky bottom-0 -mx-4 mt-auto space-y-3 border-t border-slate-200 bg-inherit px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4 dark:border-slate-700">
        <ShippingPromo subtotal={subtotal} />
        {!freeShipping && <ShippingQuote subtotal={subtotal} />}
        <p className="flex items-baseline justify-between">
          <span className="font-semibold">{total}</span>
          <span className="text-2xl font-extrabold tabular-nums text-[#0A2A66] dark:text-white">{formatCurrency(subtotal)}</span>
        </p>
        <Link href="/checkout" className={PRIMARY}>Finalizar compra</Link>
        <div className="flex flex-wrap justify-between gap-x-4 text-sm">
          <button type="button" onClick={closeCartModal} className={SECONDARY}>Seguir comprando</button>
          <a href={whatsapp(order)} target="_blank" rel="noopener noreferrer" className={SECONDARY}>Pedir por WhatsApp</a>
        </div>
      </div>
    </Sheet>
  );
}
