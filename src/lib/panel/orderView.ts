import type { Prisma } from '@prisma/client';
import { readableName, shortName } from '@/lib/catalog/partName';
import { hasBuyerEmail } from '@/lib/email/orderEmails';
import type { PanelOrder } from './orders';

/** Only what the panel shows: neither the cost of the parts nor the answer of the bank. */
export const ORDER_VIEW = {
  id: true, referenceCode: true, createdAt: true, status: true, paymentMethod: true, total: true, shippingCost: true, stockRestoredAt: true, transactionId: true, trackingNumber: true, trackingUrl: true, promoCodeApplied: true,
  customerName: true, customerEmail: true, phone: true, cedula: true, address: true, city: true, department: true, postalCode: true,
  seller: { select: { name: true } },
  products: { select: { id: true, quantity: true, unitPrice: true, product: { select: { id: true, name: true, imageUrl: true } } } },
  orderCombos: { select: { id: true, quantity: true, unitPrice: true, combo: { select: { id: true, name: true, imageUrl: true, items: { select: { quantity: true, product: { select: { name: true } } } }, surpriseGift: { select: { giftName: true } } } } } },
} satisfies Prisma.OrderSelect;

/** What a payment link of the panel saves while nobody has given the real data. */
const PENDING = { phone: '3000000000', city: 'Por coordinar', note: /^Venta (?:WhatsApp: |directa por WhatsApp - Coordinar entrega$)/ };

export function orderView(row: Prisma.OrderGetPayload<{ select: typeof ORDER_VIEW }>): PanelOrder {
  const known = row.city !== PENDING.city;
  return {
    id: row.id, reference: row.referenceCode, createdAt: row.createdAt.toISOString(), status: row.status, paymentMethod: row.paymentMethod, total: row.total, shipping: row.shippingCost,
    unreserved: row.status === 'APPROVED' && !!row.stockRestoredAt,
    customer: { name: row.customerName, email: hasBuyerEmail(row.customerEmail) ? row.customerEmail : null, phone: row.phone === PENDING.phone ? null : row.phone, document: row.cedula },
    delivery: known ? { address: row.address, city: row.city, department: row.department, postalCode: row.postalCode } : null,
    note: known ? null : row.address.replace(PENDING.note, '').trim() || null,
    tracking: { number: row.trackingNumber, url: row.trackingUrl }, transaction: row.transactionId, seller: row.seller?.name ?? null, coupon: row.promoCodeApplied, unsent: false,
    lines: [
      ...row.products.map(({ id, quantity, unitPrice, product }) => ({ key: `p${id}`, kind: 'product' as const, id: product.id, name: readableName(product.name), imageUrl: product.imageUrl, units: quantity, price: unitPrice })),
      ...row.orderCombos.map(({ id, quantity, unitPrice, combo }) => ({ key: `c${id}`, kind: 'combo' as const, id: combo.id, name: readableName(combo.name), imageUrl: combo.imageUrl, units: quantity, price: unitPrice,
        contents: [...combo.items.map((piece) => `${piece.quantity} × ${shortName(piece.product.name)}`), ...(combo.surpriseGift ? [`Regalo: ${combo.surpriseGift.giftName}`] : [])] })),
    ],
  };
}
