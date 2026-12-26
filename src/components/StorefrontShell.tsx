"use client";

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { CartProvider } from '@/context/CartContext';
import { CustomerAuthProvider } from '@/context/CustomerAuthContext';
import CartModal from '@/components/CartModal';
import ConditionalNavbar from '@/components/ConditionalNavbar';
import Footer from '@/components/Footer';
import AnnouncementBar from '@/components/AnnouncementBar';
import SeasonalGlobalTheme from '@/components/SeasonalGlobalTheme';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import ChatWidget from '@/components/ChatWidget';
import { OffersProvider } from '@/hooks/useProductPrice';
import { ShippingConfigProvider } from '@/hooks/useShippingConfig';
import { StoreMenuProvider, type StoreMenu } from '@/hooks/useStoreMenu';
import type { ShippingConfig } from '@/config/shippingRates';
import type { Offer } from '@/lib/store/saleAppliesToProduct';
import { countStep, isContact } from '@/lib/store/visits';

/** What the server reads once for every page of the store. */
export type StorefrontData = { shipping: ShippingConfig; menu: StoreMenu; offers: Offer[]; today: string };

/** How many visits there are and how many write by WhatsApp. The rest of the steps are counted where they happen. */
function VisitCounter() {
  const path = usePathname();
  useEffect(() => countStep('visita'), [path]);
  useEffect(() => {
    const pressed = ({ target }: MouseEvent) => { if (isContact(target)) countStep('whatsapp'); };
    document.addEventListener('click', pressed, true);
    return () => document.removeEventListener('click', pressed, true);
  }, []);
  return null;
}

export default function StorefrontShell({ children, shipping, menu, offers, today }: { children: React.ReactNode } & StorefrontData) {
  return (
    <CustomerAuthProvider initialUser={null}>
      <ShippingConfigProvider initial={shipping}>
        <StoreMenuProvider value={menu}>
          <OffersProvider value={offers}>
            <CartProvider>
              <SeasonalGlobalTheme today={today}>
                <AnnouncementBar />
                <ConditionalNavbar />
                <main id="main-content">
                  <ErrorBoundary>{children}</ErrorBoundary>
                </main>
                <CartModal />
                <ChatWidget />
                <Footer />
                <VisitCounter />
              </SeasonalGlobalTheme>
            </CartProvider>
          </OffersProvider>
        </StoreMenuProvider>
      </ShippingConfigProvider>
    </CustomerAuthProvider>
  );
}
