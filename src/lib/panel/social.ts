import { readableName } from '@/lib/catalog/partName';
import type { Platform } from '@/lib/meta/graphApi';
import type { CatalogueItem } from './catalogue';
import type { PanelCombo } from './combos';
import { covers, offerWords, type PanelOffer } from './offers';
import { dayName } from './period';

export const PLACES: Record<Platform, string> = { FACEBOOK: 'Facebook', INSTAGRAM: 'Instagram', BOTH: 'Facebook e Instagram' };
/** The photos that fit in one post. */
export const MOST_PHOTOS = 10;

/** The page where the posts go out. */
export interface Connection { connected: boolean; page?: string; instagram?: boolean; /** Why it does not work. */ problem?: string }
export interface SocialPost { id: string; platform: Platform; status: string; metaPostId: string | null; mediaUrl: string; caption: string; errorMessage: string | null; createdAt: string }

/** A picture of what was published: of a video, its first second. Only from the places that the panel may show. */
export const stillOf = (url: string) => url.startsWith('/') ? url : /^https:\/\/res\.cloudinary\.com\//.test(url) ? url.replace(/(\/video\/upload\/.*)\.\w+$/, '$1.jpg') : null;

const MINUTE = 60_000;
const underWay = ({ status, createdAt }: SocialPost, now: number) => status !== 'PUBLISHED' && status !== 'FAILED' && now - Date.parse(createdAt) < 10 * MINUTE;

/** Asked for both places and out in one: Instagram gave nothing to keep. */
const onlyFacebook = ({ platform, status, metaPostId }: SocialPost) => platform === 'BOTH' && status === 'PUBLISHED' && !metaPostId?.includes(',');
/** Where it is or, when it did not go out, where it was asked for. */
export const placeOf = (post: SocialPost) => PLACES[onlyFacebook(post) ? 'FACEBOOK' : post.platform];

export function postState(post: SocialPost, now: number): { label: string; tone: 'good' | 'warn' | 'bad' | 'calm' } {
  if (post.status === 'PUBLISHED') return onlyFacebook(post) ? { label: 'Solo en Facebook', tone: 'warn' } : { label: 'Publicada', tone: 'good' };
  if (post.status === 'FAILED') return { label: 'No salió', tone: 'bad' };
  return underWay(post, now) ? { label: 'Publicando', tone: 'calm' } : { label: 'Sin confirmar', tone: 'warn' };
}

/** What happened with a post that did not go well. */
export function postReason(post: SocialPost, now: number): string | undefined {
  if (post.status !== 'PUBLISHED' && post.status !== 'FAILED') return underWay(post, now) ? undefined : 'La tienda no alcanzó a saber si salió. Mira en tu página antes de repetirla.';
  // What was kept before the reasons were.
  if (onlyFacebook(post) && !post.errorMessage) return 'Ese día Instagram no estaba conectado.';
  return /^Error publicando en /.test(post.errorMessage ?? '') ? 'Facebook no la aceptó. En ese momento no se guardó el motivo.' : post.errorMessage ?? undefined;
}

/** What a post shows, with what the store already knows of it. */
export interface Subject { name: string; /** What the store says of it. */ text?: string | null; /** What has to be said in the post. */ fact?: string; photos: string[]; video?: string | null; /** Where it is bought. */ path: string; /** «Míralo», «Mírala». */ look: string }

const list = (words: string[]) => words.length > 1 ? `${words.slice(0, -1).join(', ')} y ${words[words.length - 1]}` : words[0] ?? '';
const photosOf = ({ images = [], imageUrl }: { images?: readonly string[] | null; imageUrl?: string | null }) => [...new Set([...images ?? [], imageUrl].filter((url): url is string => !!url))].slice(0, MOST_PHOTOS);

export const partSubject = (part: { id: string; slug?: string | null; name: string; description?: string | null; images?: readonly string[]; imageUrl?: string | null; videoUrl?: string | null }): Subject => ({
  name: readableName(part.name), text: part.description, photos: photosOf(part), video: part.videoUrl?.replace('/image/upload/', '/video/upload/'), path: `/products/${part.slug || part.id}`, look: 'Míralo',
});

export const comboSubject = (combo: PanelCombo): Subject => ({
  name: readableName(combo.name), text: combo.description, photos: photosOf(combo), path: `/combos/${combo.slug}`, look: 'Míralo',
  fact: `Trae: ${list(combo.items.map(({ quantity, product }) => `${quantity > 1 ? `${quantity} × ` : ''}${readableName(product.name)}`))}`,
});

export function offerSubject(offer: PanelOffer, parts: CatalogueItem[]): Subject {
  const fixed = offer.mode === 'FIXED_PRICE', chosen = fixed || offer.appliesTo === 'PRODUCT';
  const inside = chosen ? parts.filter((part) => fixed ? offer.products.some(({ productId }) => productId === part.id) : covers(offer, part)) : [];
  return {
    name: offer.name, text: offer.description, photos: inside.flatMap(({ imageUrl }) => imageUrl ? [imageUrl] : []).slice(0, MOST_PHOTOS), look: 'Mírala',
    path: inside.length === 1 ? `/products/${inside[0].slug || inside[0].id}` : offer.appliesTo === 'CATEGORY' && offer.targetCategories.length === 1 ? `/products/category/${offer.targetCategories[0]}` : '/products',
    // Until the last day that it is seen.
    fact: `${offerWords(offer)}${offer.endTime ? `, hasta el ${dayName(Date.parse(offer.endTime) - MINUTE)}` : ''}`,
  };
}

/** The address goes apart from what is written, so nobody can get it wrong. */
export const withLink = (text: string, { path, look }: Subject, site: string) => `${text.trim()}\n\n${look} aquí: ${site}${path}`;

/** A text that is already good to publish. */
export const firstCaption = (subject: Subject, site: string) => withLink(`${subject.name}\n\n${subject.fact ? `${subject.fact}.` : 'Lo tienes en nuestro almacén de La Ceja, Antioquia, y lo enviamos a toda Colombia.'}`, subject, site);

export const captionPrompt = ({ name, text, fact }: Pick<Subject, 'name' | 'text' | 'fact'>) => `Escribe el texto de una publicación de Facebook e Instagram para una tienda de repuestos de moto de La Ceja, Antioquia, que envía a toda Colombia.

Qué se publica: ${name}
${fact ? `Dato que tiene que aparecer: ${fact}\n` : ''}${text ? `Lo que dice la tienda: ${text.replace(/\s+/g, ' ').slice(0, 700)}\n` : ''}
Cómo:
- Dos o tres frases cortas, en español de Colombia, hablándole de tú a quien tiene la moto.
- Empieza por el problema que resuelve o por la moto para la que sirve.
- Un emoji como máximo y, al final, hasta tres hashtags.
- No inventes nada: ni que es original, ni garantía, ni motos compatibles, ni descuentos, ni que quedan pocas unidades.
- No escribas precios que no estén arriba, ni direcciones, ni enlaces.
Responde solo con el texto de la publicación.`;
