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
import FloatingCombos from '@/components/FloatingCombos';
import { ShippingConfigProvider } from '@/hooks/useShippingConfig';
import type { ShippingConfig } from '@/config/shippingRates';

export default function StorefrontShell({ children, shipping, today }: { children: React.ReactNode; shipping: ShippingConfig; today: string }) {
  return (
    <CustomerAuthProvider initialUser={null}>
      <ShippingConfigProvider initial={shipping}>
        <CartProvider>
          <SeasonalGlobalTheme today={today}>
            <AnnouncementBar />
            <ConditionalNavbar />
            <main id="main-content" className="pb-24 md:pb-0">
              <ErrorBoundary>{children}</ErrorBoundary>
            </main>
            <CartModal />
            <ClientOnlyWidgets />
            <FloatingCombos />
            <DynamicFooter />
          </SeasonalGlobalTheme>
        </CartProvider>
      </ShippingConfigProvider>
    </CustomerAuthProvider>
  );
}
