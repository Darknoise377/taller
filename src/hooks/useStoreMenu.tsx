"use client";

import { createContext, useContext } from "react";
import { PRODUCT_CATEGORIES, type ProductCategory } from "@/constants/productCategories";

export interface StoreMenu {
  /** The types of part that have products: no button leads to an empty page. */
  categories: readonly ProductCategory[];
  /** The motorcycles with a page of their own. */
  models: { slug: string; name: string; count: number }[];
}

const MenuContext = createContext<StoreMenu>({ categories: PRODUCT_CATEGORIES, models: [] });

/** Shares the ways into the catalogue, read by the server. */
export const StoreMenuProvider = MenuContext.Provider;

export const useStoreMenu = () => useContext(MenuContext);
