// src/types/cart.ts

import { Product } from './product';
import { Combo, ComboCartItem } from './combo';

/**
 * @interface CartItem
 * @description Define la estructura de un ítem dentro del carrito de compras.
 * Cada producto ocupa una sola línea.
 */
export interface CartItem {
  product: Product;       // Producto completo
  quantity: number;       // Cantidad de este producto en el carrito
}

/**
 * @interface CartContextType
 * @description Define la forma del valor que proveerá el CartContext.
 */
export interface CartContextType {
  items: CartItem[];      // Ítems en el carrito
  totalItems: number;     // Total de ítems (suma cantidades)
  cartTotal: number;      // Total monetario

  // 🛒 Funciones para manipular el carrito
  addToCart: (product: Product, quantity?: number) => void; // Añade y abre el carrito
  updateItemQuantity: (productId: string, quantity: number) => void; // Con 0 sale del carrito

  clearCart: () => void;

  // 🎁 Combos en el carrito
  comboItems: ComboCartItem[];
  comboTotal: number;
  addComboToCart: (combo: Combo) => void; // Añade y abre el carrito
  updateComboQuantity: (comboId: string, quantity: number) => void; // Con 0 sale del carrito

  // 🔄 Toma los precios y las unidades de ahora, y dice qué cambió
  refreshCart: () => Promise<string[]>;

  // 📦 Control modal
  isCartModalOpen: boolean;
  openCartModal: () => void;
  closeCartModal: () => void;

  // ⏳ Estado de carga
  isCartLoaded: boolean;
}
