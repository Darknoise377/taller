"use client";

import { track } from '@vercel/analytics';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { Product } from "@/types/product";
import type { CartItem, CartContextType } from "@/types/cart";
import type { Combo, ComboCartItem } from "@/types/combo";
import { addCombo, addUnits, cartToday, savedCombos, savedLines, setCombos, setUnits } from "@/lib/cart/lines";
import { countStep } from "@/lib/store/visits";

export const CartContext = createContext<CartContextType | undefined>(undefined);

type CardCartActions = Pick<CartContextType, 'addToCart'>;
const CardCartContext = createContext<CardCartActions | undefined>(undefined);

export function useCardCartActions() {
  const actions = useContext(CardCartContext);
  if (!actions) throw new Error("useCardCartActions debe usarse dentro de un CartProvider");
  return actions;
}

/** The cart lives in the browser of each visitor. A browser that keeps nothing still lets them buy. */
function kept(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}
function keep(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The cart of this page still works.
  }
}

const count = (lines: { quantity: number }[]) => lines.reduce((sum, { quantity }) => sum + quantity, 0);
const asked = (lines: { id: string; quantity: number }[]) => encodeURIComponent(lines.map(({ id, quantity }) => `${id}:${quantity}`).join(','));

type Answer = { items: { productId: string; price: number; inStock: number }[]; combos: { comboId: string; price: number; inStock: number }[] };

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [comboItems, setComboItems] = useState<ComboCartItem[]>([]);
  const [isCartModalOpen, setIsCartModalOpen] = useState(false);
  const [isCartLoaded, setIsCartLoaded] = useState(false);

  useEffect(() => {
    setItems(savedLines(kept('cart')));
    setComboItems(savedCombos(kept('cart-combos')));
    setIsCartLoaded(true);
  }, []);
  useEffect(() => { if (isCartLoaded) keep('cart', items); }, [items, isCartLoaded]);
  useEffect(() => { if (isCartLoaded) keep('cart-combos', comboItems); }, [comboItems, isCartLoaded]);

  const totalItems = count(items) + count(comboItems);
  const cartTotal = items.reduce((sum, { product, quantity }) => sum + product.price * quantity, 0);
  const comboTotal = comboItems.reduce((sum, { combo, quantity }) => sum + combo.price * quantity, 0);

  const emptyCart = totalItems === 0;
  const addToCart = useCallback((product: Product, quantity = 1) => {
    if (emptyCart) track('carrito_iniciado');
    countStep('carrito');
    setItems((cart) => addUnits(cart, product, quantity));
    setIsCartModalOpen(true);
  }, [emptyCart]);
  const cardActions = useMemo(() => ({ addToCart }), [addToCart]);

  const addComboToCart = (combo: Combo) => {
    if (emptyCart) track('carrito_iniciado');
    countStep('carrito');
    setComboItems((cart) => addCombo(cart, combo));
    setIsCartModalOpen(true);
  };

  const clearCart = () => {
    setItems([]);
    setComboItems([]);
    setIsCartModalOpen(false);
  };

  const refreshCart = useCallback(async () => {
    if (!items.length && !comboItems.length) return [];
    const parts = asked(items.map(({ product, quantity }) => ({ id: product.id, quantity })));
    const combos = asked(comboItems.map(({ combo, quantity }) => ({ id: combo.id, quantity })));
    const response = await fetch(`/api/cart/availability?items=${parts}&combos=${combos}`, { cache: 'no-store' });
    if (!response.ok) return [];
    const now = await response.json() as Answer;
    const today = cartToday(items, comboItems, {
      items: now.items.map(({ productId, price, inStock }) => ({ id: productId, price, stock: inStock })),
      combos: now.combos.map(({ comboId, price, inStock }) => ({ id: comboId, price, stock: inStock })),
    });
    if (today.notes.length) {
      setItems(today.items);
      setComboItems(today.combos);
    }
    return today.notes;
  }, [items, comboItems]);

  const openCartModal = useCallback(() => setIsCartModalOpen(true), []);
  const closeCartModal = useCallback(() => setIsCartModalOpen(false), []);

  return (
    <CartContext.Provider
      value={{
        items,
        totalItems,
        cartTotal,
        addToCart,
        updateItemQuantity: (productId, quantity) => setItems((cart) => setUnits(cart, productId, quantity)),
        clearCart,
        comboItems,
        comboTotal,
        addComboToCart,
        updateComboQuantity: (comboId, quantity) => setComboItems((cart) => setCombos(cart, comboId, quantity)),
        refreshCart,
        isCartModalOpen,
        openCartModal,
        closeCartModal,
        isCartLoaded,
      }}
    >
      <CardCartContext.Provider value={cardActions}>{children}</CardCartContext.Provider>
    </CartContext.Provider>
  );
}
