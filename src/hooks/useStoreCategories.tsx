"use client";

import { createContext, useContext } from "react";
import { PRODUCT_CATEGORIES, type ProductCategory } from "@/constants/productCategories";

const StoreCategories = createContext<readonly ProductCategory[]>(PRODUCT_CATEGORIES);

/** Shares the categories that have products, read by the server: no button leads to an empty page. */
export const StoreCategoriesProvider = StoreCategories.Provider;

export const useStoreCategories = () => useContext(StoreCategories);
