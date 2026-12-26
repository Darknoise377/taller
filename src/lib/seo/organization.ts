import { SITE_NAME } from '@/lib/seo/brand';
import { getBaseUrl } from '@/lib/site';
import { CONTACT } from '@/lib/store/contact';

const baseUrl = getBaseUrl();

/** The store as Google reads it: who, where, when, and the returns that the page /devoluciones explains. */
export const organizationJsonLd = {
  '@context': 'https://schema.org',
  '@type': ['AutoPartsStore', 'AutoRepair'],
  name: SITE_NAME,
  url: baseUrl,
  logo: `${baseUrl}/logo.png`,
  image: `${baseUrl}/images/mostrador.webp`,
  description: 'Taller especializado en motos y almacén de repuestos originales y genéricos. Servicio técnico, mantenimiento y venta de partes para todas las marcas.',
  email: CONTACT.email,
  telephone: '+573015271104',
  address: {
    '@type': 'PostalAddress',
    streetAddress: CONTACT.street,
    addressLocality: 'La Ceja',
    addressRegion: 'Antioquia',
    addressCountry: 'CO',
  },
  geo: { '@type': 'GeoCoordinates', latitude: 6.0333, longitude: -75.4333 },
  contactPoint: [{ '@type': 'ContactPoint', telephone: '+573015271104', contactType: 'customer service', areaServed: 'CO', availableLanguage: ['es'] }],
  openingHoursSpecification: [{
    '@type': 'OpeningHoursSpecification',
    dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
    opens: '08:00',
    closes: '18:00',
  }],
  sameAs: [CONTACT.facebook, CONTACT.instagram],
  priceRange: '$$',
  hasMap: CONTACT.map,
  hasMerchantReturnPolicy: {
    '@type': 'MerchantReturnPolicy',
    applicableCountry: 'CO',
    returnPolicyCountry: 'CO',
    returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
    merchantReturnDays: 5,
    returnMethod: 'https://schema.org/ReturnByMail',
    returnFees: 'https://schema.org/ReturnFeesCustomerResponsibility',
    refundType: 'https://schema.org/FullRefund',
    merchantReturnLink: `${baseUrl}/devoluciones`,
  },
};
