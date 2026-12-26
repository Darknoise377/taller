import { readableName, shortName } from '@/lib/catalog/partName';
import type { CartItem } from '@/types/cart';
import type { PromotionCode } from '@/types/code';
import type { Combo, ComboCartItem } from '@/types/combo';
import type { Product } from '@/types/product';
import { calculateDiscountedTotal, formatCurrency } from '@/utils/formatCurrency';

/** Never above the units that exist. Carts saved long ago do not say how many there were. */
export const upToStock = (quantity: number, stock: number | undefined) => Math.max(1, Math.min(Math.floor(quantity), stock || Infinity));

/** The cart with more units of a part, which has one line only. Its price and units are the ones just seen. */
export function addUnits(cart: CartItem[], product: Product, quantity: number): CartItem[] {
  const line = cart.find((item) => item.product.id === product.id);
  const next = { product, quantity: upToStock((line?.quantity ?? 0) + quantity, product.stock) };
  return line ? cart.map((item) => item === line ? next : item) : [...cart, next];
}

/** The cart with another number of units of a part. With none, its line goes away. */
export const setUnits = (cart: CartItem[], productId: string, quantity: number): CartItem[] =>
  cart.flatMap((item) => item.product.id !== productId ? item : quantity < 1 ? [] : { ...item, quantity: upToStock(quantity, item.product.stock) });

/** The same for the combos. */
export function addCombo(cart: ComboCartItem[], combo: Combo, quantity = 1): ComboCartItem[] {
  const line = cart.find((item) => item.combo.id === combo.id);
  const next = { combo, quantity: upToStock((line?.quantity ?? 0) + quantity, combo.stock) };
  return line ? cart.map((item) => item === line ? next : item) : [...cart, next];
}

export const setCombos = (cart: ComboCartItem[], comboId: string, quantity: number): ComboCartItem[] =>
  cart.flatMap((item) => item.combo.id !== comboId ? item : quantity < 1 ? [] : { ...item, quantity: upToStock(quantity, item.combo.stock) });

type Saved = { id: string; name: string; price: number };
const isLine = (quantity: unknown, saved: Partial<Saved> | undefined): saved is Saved =>
  typeof quantity === 'number' && quantity > 0 && typeof saved?.id === 'string' && typeof saved.name === 'string' && typeof saved.price === 'number';

const list = <T>(value: unknown): Partial<T>[] => Array.isArray(value) ? value.map((line) => line ?? {}) : [];

/** The parts and the combos that the browser kept. */
export const savedLines = (value: unknown): CartItem[] => list<CartItem>(value)
  .reduce<CartItem[]>((cart, { product, quantity = 0 }) => isLine(quantity, product) ? addUnits(cart, product, quantity) : cart, []);

export const savedCombos = (value: unknown): ComboCartItem[] => list<ComboCartItem>(value)
  .reduce<ComboCartItem[]>((cart, { combo, quantity = 0 }) => isLine(quantity, combo) ? addCombo(cart, combo, quantity) : cart, []);

/** The price and the units of this moment. */
export type Today = { id: string; price: number; stock: number };

/** The cart as it can be bought now, and what the buyer has to know about the change. A line without news stays as it is. */
export function cartToday(items: CartItem[], combos: ComboCartItem[], today: { items: Today[]; combos: Today[] }) {
  const notes: string[] = [];
  const check = (name: string, price: number, quantity: number, now: Today) => {
    if (now.stock <= 0) notes.push(`«${name}» se agotó y salió de tu carrito.`);
    else {
      if (now.stock < quantity) notes.push(`De «${name}» solo ${now.stock === 1 ? 'queda 1 unidad' : `quedan ${now.stock} unidades`}.`);
      if (now.price !== price) notes.push(`«${name}» ahora cuesta ${formatCurrency(now.price)}. Antes costaba ${formatCurrency(price)}.`);
    }
    return Math.min(quantity, now.stock);
  };
  return {
    items: items.flatMap((line) => {
      const { product } = line, now = today.items.find(({ id }) => id === product.id);
      if (!now) return line;
      const quantity = check(shortName(product.name), product.price, line.quantity, now);
      return quantity > 0 ? { product: { ...product, price: now.price, stock: now.stock }, quantity } : [];
    }),
    combos: combos.flatMap((line) => {
      const { combo } = line, now = today.combos.find(({ id }) => id === combo.id);
      if (!now) return line;
      const quantity = check(readableName(combo.name), combo.price, line.quantity, now);
      return quantity > 0 ? { combo: { ...combo, price: now.price, stock: now.stock }, quantity } : [];
    }),
    notes,
  };
}

/** What a code takes off, as the order counts it: one for some parts does not touch the others nor the combos. */
export function promotionDiscount({ discount, appliesTo = 'ALL', targetCategories = [], targetProductIds = [] }: PromotionCode, items: CartItem[], comboTotal: number): number {
  const reached = items.filter(({ product }) => appliesTo === 'ALL' || (appliesTo === 'CATEGORY' ? targetCategories.includes(product.category) : targetProductIds.includes(product.id)));
  const amount = reached.reduce((sum, { product, quantity }) => sum + product.price * quantity, appliesTo === 'ALL' ? comboTotal : 0);
  return calculateDiscountedTotal(amount, discount).discountAmount;
}
