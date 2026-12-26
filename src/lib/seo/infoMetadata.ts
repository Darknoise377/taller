import type { Metadata } from 'next';
import { SITE_NAME } from '@/lib/seo/brand';
import { STORE_PICTURE } from '@/lib/seo/share';

/** What Google and WhatsApp receive from a page of information. */
export const infoMetadata = (path: string, title: string, description: string): Metadata => ({
  title,
  description,
  alternates: { canonical: path },
  openGraph: { title: `${title} | ${SITE_NAME}`, description, url: path, type: 'website', locale: 'es_CO', images: [STORE_PICTURE] },
});
