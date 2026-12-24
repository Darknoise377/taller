"use client";

import { CartProvider } from '@/context/CartContext';
import { CustomerAuthProvider } from '@/context/CustomerAuthContext';
import CartModal from '@/components/CartModal';
import ConditionalNavbar from '@/components/ConditionalNavbar';
import DynamicFooter from '@/components/DynamicFooter';
import AnnouncementBar from '@/components/AnnouncementBar';
import SeasonalGlobalTheme from '@/components/SeasonalGlobalTheme';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import ClientOnlyWidgets from '@/components/ClientOnlyWidgets';
import { ShippingConfigProvider } from '@/hooks/useShippingConfig';
import { StoreCategoriesProvider } from '@/hooks/useStoreCategories';
import type { ShippingConfig } from '@/config/shippingRates';
import type { ProductCategory } from '@/constants/productCategories';

/** What the server reads once for every page of the store. */
export type StorefrontData = { shipping: ShippingConfig; categories: readonly ProductCategory[]; today: string };

export default function StorefrontShell({ children, shipping, categories, today }: { children: React.ReactNode } & StorefrontData) {
  return (
    <CustomerAuthProvider initialUser={null}>
      <ShippingConfigProvider initial={shipping}>
        <StoreCategoriesProvider value={categories}>
          <CartProvider>
            <SeasonalGlobalTheme today={today}>
              <AnnouncementBar />
              <ConditionalNavbar />
              <main id="main-content" className="pb-24 md:pb-0">
                <ErrorBoundary>{children}</ErrorBoundary>
              </main>
              <CartModal />
              <ClientOnlyWidgets />
              <DynamicFooter />
            </SeasonalGlobalTheme>
          </CartProvider>
        </StoreCategoriesProvider>
      </ShippingConfigProvider>
    </CustomerAuthProvider>
  );
}
