/** Textos de una publicación. Funciones puras para el servidor y el panel. */
import { DEFAULT_TITLE_LIMIT, EMOJI, sanitizeTitle } from '@/utils/meliSanitizer';

export const DESCRIPTION_LIMIT = 50000;
export const DEFAULT_WARRANTY = { WARRANTY_TYPE: 'Garantía del vendedor', WARRANTY_TIME: '90 días' };
export const WARRANTY_TYPES = ['Garantía del vendedor', 'Garantía de fábrica'];

const ENTITIES: Record<string, string> = { amp:'&', lt:'<', gt:'>', quot:'"', nbsp:' ', '#39':"'" };

/** MeLi solo admite texto plano. Quita HTML, marcas de Markdown y emojis, y conserva los saltos de línea. */
export function plainText(raw?: string | null) {
  return (raw ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/<\s*(?:br|\/p|\/div|\/li|\/h[1-6]|\/tr)\s*\/?>/gi, '\n')
    .replace(/<\s*li\b[^>]*>/gi, '- ')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(amp|lt|gt|quot|nbsp|#39);/g, (_, name: string) => ENTITIES[name])
    .replace(/^[ \t]*(?:[•●▪◦‣·∙✓✔☑✅➤►▶➡➔→]|\*(?!\*))[\s\u{FE0F}]*/gmu, '- ')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '')
    .replace(/(\*\*|__)(\S(?:.*?\S)?)\1/g, '$2')
    .replace(EMOJI, '')
    // Anything else outside the basic plane, and control characters except the line break.
    .replace(/[\u{10000}-\u{10FFFF}]/gu, '')
    .replace(/[\u0000-\u0009\u000B-\u001F\u007F\u00A0]/g, ' ')
    .replace(/[ ]{2,}/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const join = (blocks: string[]) => blocks.filter(Boolean).join('\n\n').slice(0, DESCRIPTION_LIMIT).trimEnd();
const section = (title: string, lines: string[]) => lines.length ? [title, ...lines].join('\n') : '';
const listed = (values?: string[] | null) => (values ?? []).map(v => plainText(v)).filter(Boolean).join(', ');

export type Warranty = { WARRANTY_TYPE?: string; WARRANTY_TIME?: string };
export function warrantyText(warranty: Warranty = DEFAULT_WARRANTY) {
  const type = warranty.WARRANTY_TYPE || DEFAULT_WARRANTY.WARRANTY_TYPE;
  const time = warranty.WARRANTY_TIME || DEFAULT_WARRANTY.WARRANTY_TIME;
  return `${type}: ${time}.`;
}

const FIT = 'Confirma la marca, el modelo, el año y el cilindraje de tu moto. Si tienes dudas sobre la compatibilidad, escríbenos en Preguntas antes de comprar.';

export type ProductCopy = { description?: string | null; brand?: string | null; sku?: string | null;
  diagramNumber?: string | null; sizes?: string[] | null; colors?: string[] | null };

/** Descripción sugerida: el texto de la tienda y los datos registrados. No agrega hechos que no estén en el catálogo. */
export function productDescription(product: ProductCopy, warranty?: Warranty) {
  const facts = ([['Marca', product.brand], ['Referencia', product.sku], ['Número de despiece', product.diagramNumber],
    ['Tallas o medidas', listed(product.sizes)], ['Colores', listed(product.colors)]] as [string, string | null | undefined][])
    .flatMap(([label, value]) => plainText(value) ? [`- ${label}: ${plainText(value)}`] : []);
  return join([plainText(product.description), section('DATOS DEL PRODUCTO', facts),
    section('ANTES DE COMPRAR', [FIT]), section('GARANTÍA', [warrantyText(warranty)])]);
}

export type ComboCopy = { description?: string | null;
  items: { quantity: number; product: { name: string; brand?: string | null; sku?: string | null } }[] };
export function comboDescription(combo: ComboCopy, warranty?: Warranty) {
  const parts = combo.items.map(({ quantity, product }) => {
    const detail = [product.brand && `marca ${plainText(product.brand)}`, product.sku && `ref. ${plainText(product.sku)}`].filter(Boolean);
    return `- ${quantity} × ${plainText(product.name)}${detail.length ? ` (${detail.join(', ')})` : ''}`;
  });
  return join([plainText(combo.description), section('EL KIT INCLUYE', parts),
    section('ANTES DE COMPRAR', [FIT]), section('GARANTÍA', [warrantyText(warranty)])]);
}

// ─── Nombre ──────────────────────────────────────────────────────────────────

const LOWER = new Set('de del la las el los un una para con sin y e o u en a al por que tu tus su sus se'.split(' '));
// Palabras de hasta tres letras que no son siglas ni modelos.
const SHORT_WORDS = new Set('kit eje luz par set pin gas gel rin ala ojo uña pie pro max top ser dos uno'.split(' '));
const MODELS = new Set('NMAX XMAX DTSI DTS-I BWIS ABS LED'.split(' '));
const UNITS = /^(\d+(?:[.,]\d+)?)(cc|mm|cm|ml|kg|gr|mts?)$/i;

export function isShouting(text: string) {
  const letters = text.replace(/[^\p{L}]/gu, '');
  return letters.length > 8 && letters.replace(/[^\p{Lu}]/gu, '').length > letters.length * 0.8;
}

function readableWord(word: string, first: boolean, compound: boolean) {
  const unit = word.match(UNITS);
  if (unit) return unit[1] + unit[2].toLowerCase();
  // The single letter in O-Ring or X-Ring is part of the name, not a conjunction.
  if (/\d/.test(word) || MODELS.has(word.toUpperCase()) || (compound && word.length === 1)) return word;
  const lower = word.toLowerCase();
  if (LOWER.has(lower)) return first ? lower[0].toUpperCase() + lower.slice(1) : lower;
  // KTM, AKT, NS and longer codes without vowels are models or brands, not words.
  if (!SHORT_WORDS.has(lower) && (word.length <= 3 || !/[aeiouáéíóúü]/i.test(word))) return word.toUpperCase();
  return lower[0].toUpperCase() + lower.slice(1);
}

/** Nombre sugerido. Pasa de mayúsculas sostenidas a lectura normal y conserva siglas, modelos y cilindrajes. */
export function readableTitle(raw: string, limit = DEFAULT_TITLE_LIMIT) {
  const clean = sanitizeTitle(raw, Infinity);
  let first = true;
  const text = isShouting(clean) ? clean.replace(/[\p{L}\d.,]*[\p{L}\d]/gu, (word, offset: number) => {
    const result = readableWord(word, first, clean[offset + word.length] === '-' || clean[offset - 1] === '-');
    first = false;
    return result;
  }) : clean;
  return sanitizeTitle(text, limit);
}

/** El nombre publicado termina a mitad del nombre de la tienda. */
export function wasCut(published: string, original: string) {
  const [a, b] = [published, original].map(t => t.replace(/\s+/g, ' ').trim().toLowerCase());
  return a.length >= 20 && b.length > a.length && b.startsWith(a) && /[\p{L}\d]/u.test(b[a.length]) && /[\p{L}\d]/u.test(a[a.length - 1]);
}

/** Cifras de un borrador que no aparecen en el catálogo. Ayuda a detectar medidas o modelos inventados. */
export function unsupportedFigures(draft: string, source: string) {
  const figures = (text: string) => text.match(/\d+(?:[.,]\d+)*/g)?.map(n => n.replace(/,/g, '.')) ?? [];
  const known = new Set(figures(source));
  return [...new Set(figures(draft))].filter(n => !known.has(n));
}

export function titleIssues(title: string, limit = DEFAULT_TITLE_LIMIT) {
  const issues: string[] = [];
  const text = title.trim();
  if (text.split(/\s+/).filter(w => /[\p{L}\d]/u.test(w)).length < 3) issues.push('El nombre tiene menos de 3 palabras');
  if (text.length > limit) issues.push(`El nombre tiene más de ${limit} letras`);
  if (isShouting(text)) issues.push('El nombre está todo en mayúsculas');
  if (sanitizeTitle(text, Infinity) !== text.replace(/\s+/g, ' ')) issues.push('El nombre tiene promociones, datos de contacto o símbolos que no se permiten');
  return issues;
}
