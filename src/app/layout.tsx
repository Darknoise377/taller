// src/app/layout.tsx
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "../styles/globals.css";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { Analytics } from "@vercel/analytics/next";
import RouteShell from '@/components/RouteShell';
import { Toaster } from 'sonner';
import { ThemeProvider } from "./theme-provider";
import { getBaseUrl, getBaseUrlAsUrl } from "@/lib/site";
import { SITE_NAME, SITE_DESCRIPTION, SITE_KEYWORDS } from "@/lib/seo/brand";
import { DEFAULT_SHIPPING_CONFIG, colombiaDay } from "@/config/shippingRates";
import { getShippingConfig } from "@/lib/store/getShippingConfig";
import { getStoreCategories } from "@/lib/store/getStoreCategories";

// Every page knows the day it was written: none may keep a finished campaign for long.
export const revalidate = 3600;

const inter = Inter({ subsets: ["latin"], display: "swap" });

const metadataBase = getBaseUrlAsUrl();
const baseUrl = getBaseUrl();

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "AutoRepair",
  name: SITE_NAME,
  url: baseUrl,
  logo: `${baseUrl}/logo.png`,
  image: `${baseUrl}/logo.png`,
  description: "Taller especializado en motos y almacén de repuestos originales y genéricos. Servicio técnico, mantenimiento y venta de partes para todas las marcas.",
  address: {
    "@type": "PostalAddress",
    streetAddress: "Calle 27 #14-29",
    addressLocality: "La Ceja",
    addressRegion: "Antioquia",
    addressCountry: "CO",
  },
  geo: {
    "@type": "GeoCoordinates",
    latitude: 6.0333,
    longitude: -75.4333,
  },
  contactPoint: [
    {
      "@type": "ContactPoint",
      telephone: "+57-301-527-1104",
      contactType: "customer service",
      areaServed: "CO",
      availableLanguage: ["es"],
    },
  ],
  openingHoursSpecification: [
    {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
      opens: "08:00",
      closes: "18:00",
    },
  ],
  sameAs: ["https://www.facebook.com/AlmacenyTallerAYR/", "https://www.instagram.com/motoservicioayr/"],
  priceRange: "$$",
  hasMap: "https://www.google.com/maps/search/?api=1&query=Calle+27+%2314-29+La+Ceja+Antioquia+Colombia",
};

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: SITE_NAME,
  url: baseUrl,
  inLanguage: "es-CO",
  description: "Repuestos para motos, servicio técnico especializado y accesorios. Atendemos todas las marcas en La Ceja, Antioquia.",
  potentialAction: {
    "@type": "SearchAction",
    target: `${baseUrl}/products?q={search_term_string}`,
    "query-input": "required name=search_term_string",
  },
};

export const metadata: Metadata = {
  metadataBase,
  title: {
    default: `${SITE_NAME} | Repuestos y Servicio Técnico`,
    template: `%s | ${SITE_NAME}`,
  },
  verification: {
    google: 'LrpGkdzMiwUUroB6f4C6m3xBPZRa749YcGknw0_Rvjo',
  },
  description: SITE_DESCRIPTION,
  keywords: SITE_KEYWORDS,
  alternates: {
    canonical: "/",
  },
  icons: {
    // Small files only: the full logo weighs 850 KB and browsers fetch icons with priority.
    icon: [{ url: "/icon.svg", type: "image/svg+xml", sizes: "any" }],
    apple: "/apple-touch-icon.png",
  },
  openGraph: {
    type: "website",
    locale: "es_CO",
    siteName: SITE_NAME,
    url: "/",
    title: `${SITE_NAME} | Repuestos y Servicio Técnico`,
    description: SITE_DESCRIPTION,
    images: [
      {
        url: `${baseUrl}/og-home.jpg`,
        width: 1200,
        height: 630,
        alt: SITE_NAME,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} | Repuestos y Servicio Técnico`,
    description: SITE_DESCRIPTION,
    images: [`${baseUrl}/og-home.jpg`],
    creator: '@motoservicioayr',
    site: '@motoservicioayr',
  },
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [shipping, categories] = await Promise.all([
    getShippingConfig().catch((error) => {
      console.error("Error loading store settings:", error);
      return DEFAULT_SHIPPING_CONFIG;
    }),
    getStoreCategories(),
  ]);

return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" content="#0A2A66" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#070617" media="(prefers-color-scheme: dark)" />
      </head>
      <body className={`${inter.className} m-0 p-0 bg-white text-slate-900 dark:bg-[#070617] dark:text-slate-100`}>
        <ThemeProvider>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] focus:px-4 focus:py-2 focus:rounded-full focus:bg-white/90 dark:focus:bg-[#070617]/90 focus:text-slate-900 dark:focus:text-slate-100 focus:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0A2A66]"
          >
            Saltar al contenido
          </a>
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }}
          />
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }}
          />
          <RouteShell shipping={shipping} categories={categories} today={colombiaDay()}>{children}</RouteShell>
          <Toaster position="top-center" richColors closeButton />
          {process.env.NODE_ENV === 'production' && <SpeedInsights />}
          {process.env.NODE_ENV === 'production' && <Analytics />}
        </ThemeProvider>
      </body>
    </html>
  );
}

