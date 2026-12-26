import { getProductCategoryLabel } from '@/constants/productCategories';
import { partBrand, partReference, readableText, shortName } from '@/lib/catalog/partName';
import { prisma } from '@/lib/prisma';
import { SITE_NAME } from '@/lib/seo/brand';
import { getBaseUrl } from '@/lib/site';
import { getActiveOffers } from '@/lib/store/getActiveOffers';
import { priceToday } from '@/lib/store/saleAppliesToProduct';

const SIGNS: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
/** One control character would leave the whole list unreadable. */
const xml = (text: string) => text.replace(/[^\P{Cc}\n\r\t]/gu, '').replace(/[&<>"']/g, (sign) => SIGNS[sign]);

/** Facebook only takes JPEG and PNG. Cloudinary gives the format that the address asks for. */
const accepted = (photo: string) => photo.replace(/^(https:\/\/res\.cloudinary\.com\/.+)\.(?:webp|avif|heic)$/i, '$1.jpg');

/**
 * Every part of the store for the free listings of Google and the shop of Facebook, which read it by its address once a day:
 * https://support.google.com/merchants/answer/7052112 and https://developers.facebook.com/docs/commerce-platform/catalog/fields
 */
export async function productFeed(availability: { yes: string; no: string }) {
  const base = getBaseUrl();
  const [parts, offers] = await Promise.all([
    prisma.product.findMany({
      orderBy: { createdAt: 'desc' },
      select: { id: true, slug: true, name: true, description: true, price: true, currency: true, imageUrl: true, images: true, sku: true, brand: true, stock: true, category: true },
    }),
    getActiveOffers(),
  ]);

  const items = parts.flatMap((part) => {
    const photos = part.images.length ? part.images : part.imageUrl ? [part.imageUrl] : [];
    if (!photos.length) return [];
    const { displayPrice } = priceToday(part, offers);
    const money = (amount: number) => `${amount.toFixed(2)} ${part.currency || 'COP'}`;
    const [photo, ...others] = photos.map(accepted);
    const fields: [name: string, value: string | false | undefined][] = [
      ['id', part.id],
      ['title', shortName(part.name, 140).slice(0, 150)],
      ['description', readableText(part.description).slice(0, 5000)],
      ['link', `${base}/products/${part.slug ?? part.id}`],
      ['image_link', photo],
      ...others.slice(0, 10).map((other): [string, string] => ['additional_image_link', other]),
      ['availability', part.stock > 0 ? availability.yes : availability.no],
      // A price above the usual one is the price, not a discount.
      ['price', money(Math.max(part.price, displayPrice))],
      ['sale_price', displayPrice < part.price && money(displayPrice)],
      ['condition', 'new'],
      ['brand', partBrand(part.brand, part.name)],
      ['mpn', partReference(part.sku)],
      ['product_type', `Repuestos para moto > ${getProductCategoryLabel(part.category)}`],
    ];
    return `<item>\n${fields.flatMap(([name, value]) => value ? `<g:${name}>${xml(value)}</g:${name}>\n` : []).join('')}</item>`;
  });

  return new Response(`<?xml version="1.0" encoding="UTF-8"?>
<rss xmlns:g="http://base.google.com/ns/1.0" version="2.0">
<channel>
<title>${xml(SITE_NAME)}</title>
<link>${base}</link>
<description>Repuestos para moto</description>
${items.join('\n')}
</channel>
</rss>`, { headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, s-maxage=600' } });
}
