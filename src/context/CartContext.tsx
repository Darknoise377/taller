"use client";

import { track } from '@vercel/analytics';
import React, {
  createContext,
  useContext,
  useCallback,
  useRef,
  useState,
  useEffect,
  useMemo,
  ReactNode,
} from "react";
import { Product } from "@/types/product";
import { CartItem, CartContextType } from "@/types/cart";
import type { Combo, ComboCartItem } from "@/types/combo";
import { toast } from "sonner";

// ✅ Creamos el contexto del carrito
export const CartContext = createContext<CartContextType | undefined>(undefined);

type CardCartActions = Pick<CartContextType, 'addToCart' | 'openCartModal'>;
const CardCartContext = createContext<CardCartActions | undefined>(undefined);

export function useCardCartActions() {
  const actions = useContext(CardCartContext);
  if (!actions) throw new Error("useCardCartActions debe usarse dentro de un CartProvider");
  return actions;
}

// ✅ Hook para usar el carrito
export const useCart = (): CartContextType => {
  const context = useContext(CartContext);
  if (!context)
    throw new Error("useCart debe usarse dentro de un CartProvider");
  return context;
};

// Props del proveedor
interface CartProviderProps {
  children: ReactNode;
}

// ✅ URL del API, fallback seguro
const API_URL = process.env.NEXT_PUBLIC_API_URL || "/api";

function isValidCartItem(value: unknown): value is CartItem {
  if (!value || typeof value !== "object") return false;

  const maybeItem = value as {
    quantity?: unknown;
    product?: { id?: unknown; price?: unknown; name?: unknown };
  };

  return (
    typeof maybeItem.quantity === "number" &&
    maybeItem.quantity > 0 &&
    !!maybeItem.product &&
    typeof maybeItem.product.id === "string" &&
    typeof maybeItem.product.name === "string" &&
    typeof maybeItem.product.price === "number"
  );
}

function sanitizeCartItems(value: unknown): CartItem[] {
  if (!Array.isArray(value)) return [];

  return value
    .filter(isValidCartItem)
    .map((item) => ({
      ...item,
      quantity: Math.max(1, Math.floor(item.quantity)),
    }));
}

export const CartProvider: React.FC<CartProviderProps> = ({ children }) => {
  const [items, setItems] = useState<CartItem[]>([]);
  const [comboItems, setComboItems] = useState<ComboCartItem[]>([]);
  const [isCartModalOpen, setIsCartModalOpen] = useState(false);
  const [isCartLoaded, setIsCartLoaded] = useState(false);

  /** 🔢 Totales calculados */
  const totalItems = useMemo(
    () => items.reduce((sum, item) => sum + (item.quantity || 0), 0)
        + comboItems.reduce((sum, ci) => sum + (ci.quantity || 0), 0),
    [items, comboItems]
  );

  const cartTotal = useMemo(
    () =>
      items.reduce(
        (sum, item) =>
          sum + (item.product.price || 0) * (item.quantity || 0),
        0
      ),
    [items]
  );

  // Replay edits made while the initial read is in flight, including a clear.
  type CartEdit = (current: CartItem[]) => CartItem[];
  const pendingEdits = useRef<CartEdit[] | null>([]);
  const skipInitialWrite = useRef(false);
  const editItems = useCallback((edit: CartEdit) => {
    skipInitialWrite.current = false;
    pendingEdits.current?.push(edit);
    setItems(edit);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const hydrate = async () => {
      let initial: CartItem[] = [];
      try {
        const stored = localStorage.getItem("cart");
        if (stored) initial = sanitizeCartItems(JSON.parse(stored));
      } catch {
        localStorage.removeItem("cart");
      }

      const fromStorage = initial.length > 0;
      if (!fromStorage) {
        try {
          const res = await fetch(`${API_URL}/cart`, { cache: "no-store", signal: controller.signal });
          if (res.ok) initial = sanitizeCartItems(await res.json());
        } catch {
          // Pending local edits still apply if the initial read fails.
        }
      }
      if (controller.signal.aborted) return;
      const edits = pendingEdits.current ?? [];
      pendingEdits.current = null;
      skipInitialWrite.current = !fromStorage && edits.length === 0;
      setItems(edits.reduce((cart, edit) => edit(cart), initial));
      setIsCartLoaded(true);
    };
    void hydrate();
    return () => controller.abort();
  }, []);

  /** 💾 Guardar carrito en localStorage y backend */
  useEffect(() => {
    if (!isCartLoaded) return;
    const sanitizedItems = sanitizeCartItems(items);

    if (typeof window !== "undefined") {
      localStorage.setItem("cart", JSON.stringify(sanitizedItems));
    }

    if (skipInitialWrite.current) {
      skipInitialWrite.current = false;
      return;
    }

    fetch(`${API_URL}/cart`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sanitizedItems),
    }).catch((err) => console.error("Error sincronizando carrito:", err));
  }, [items, isCartLoaded]);

  /** 🛒 Funciones de carrito */
  const emptyCart = totalItems === 0;
  const addToCart = useCallback((
    product: Product,
    quantity: number,
    selectedSize?: string,
    selectedColor?: string
  ) => {
    if (!product || !product.id) return;

    if (emptyCart) track('carrito_iniciado');
    editItems((prev) => {
      const index = prev.findIndex(
        (item) =>
          item.product.id === product.id &&
          item.selectedSize === selectedSize &&
          item.selectedColor === selectedColor
      );

      if (index > -1) {
        const updated = [...prev];
        updated[index] = {
          ...updated[index],
          quantity: updated[index].quantity + quantity,
        };
        return updated;
      }

      return [...prev, { product, quantity, selectedSize, selectedColor }];
    });

    toast.success(`${product.name} añadido al carrito`);
  }, [editItems, emptyCart]);

  const removeItem = (
    productId: string,
    selectedSize?: string,
    selectedColor?: string
  ) => {
    editItems((prev) =>
      prev.filter(
        (item) =>
          item.product.id !== productId ||
          item.selectedSize !== selectedSize ||
          item.selectedColor !== selectedColor
      )
    );
  };

  const updateItemQuantity = (
    productId: string,
    newQuantity: number,
    selectedSize?: string,
    selectedColor?: string
  ) => {
    editItems((prev) => {
      if (newQuantity <= 0) {
        return prev.filter(
          (item) =>
            item.product.id !== productId ||
            item.selectedSize !== selectedSize ||
            item.selectedColor !== selectedColor
        );
      }

      return prev.map((item) =>
        item.product.id === productId &&
        item.selectedSize === selectedSize &&
        item.selectedColor === selectedColor
          ? { ...item, quantity: Math.max(1, newQuantity) }
          : item
      );
    });
  };

  const clearCart = () => {
    editItems(() => []);
    setComboItems([]);
    setIsCartModalOpen(false);
  };

  /** 🎁 Combo cart functions */
  const comboTotal = useMemo(
    () => comboItems.reduce((sum, ci) => sum + (ci.combo.price || 0) * (ci.quantity || 0), 0),
    [comboItems]
  );

  const addComboToCart = (combo: Combo, quantity = 1) => {
    if (!combo?.id) return;
    if (totalItems === 0) track('carrito_iniciado');
    setComboItems((prev) => {
      const idx = prev.findIndex((ci) => ci.combo.id === combo.id);
      if (idx > -1) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], quantity: updated[idx].quantity + quantity };
        return updated;
      }
      return [...prev, { combo, quantity }];
    });
    toast.success(`Combo "${combo.name}" añadido al carrito 🎁`);
  };

  const removeComboFromCart = (comboId: string) => {
    setComboItems((prev) => prev.filter((ci) => ci.combo.id !== comboId));
  };

  const updateComboQuantity = (comboId: string, newQuantity: number) => {
    setComboItems((prev) => {
      if (newQuantity <= 0) return prev.filter((ci) => ci.combo.id !== comboId);
      return prev.map((ci) =>
        ci.combo.id === comboId ? { ...ci, quantity: newQuantity } : ci
      );
    });
  };

  /** 📦 Control del modal */
  const openCartModal = useCallback(() => setIsCartModalOpen(true), []);
  const cardActions = useMemo(() => ({ addToCart, openCartModal }), [addToCart, openCartModal]);
  const closeCartModal = () => setIsCartModalOpen(false);

  /** 🎉 Legacy notification placeholder */
  const CartNotification = null;

  return (
    <CartContext.Provider
      value={{
        items,
        totalItems,
        cartTotal,
        addToCart,
        removeItem,
        updateItemQuantity,
        clearCart,
        comboItems,
        comboTotal,
        addComboToCart,
        removeComboFromCart,
        updateComboQuantity,
        isCartModalOpen,
        openCartModal,
        closeCartModal,
        isCartLoaded,
        CartNotification,
      }}
    >
      <CardCartContext.Provider value={cardActions}>{children}</CardCartContext.Provider>
    </CartContext.Provider>
  );
};
