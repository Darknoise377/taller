/**
 * Mercado Libre Colombia title sanitization & formatting utilities.
 * Pure functions: safe for both client and server components.
 */

/** Used when the category does not report its own `max_title_length`. */
export const DEFAULT_TITLE_LIMIT = 60;

/** Limit of almost every category in use. Publishing and the sheet apply the one of each category. */
export const MAX_TITLE_LIMIT = 200;

export const MELI_FORBIDDEN_WORDS = /\b(oferta|descuento|gratis|promo|rebaja|sale|%off|envio gratis)\b/gi;

/**
 * Colombian phone numbers only (mobile 3xx, landline 60x, optional +57).
 * Lists of models or displacements such as "150-160-200" are compatibility data and must survive.
 */
const PHONES = /(?:\+?\b57[\s.-]?)?\(?\b(?:3\d{2}|60[1-8])\)?[\s.-]?\d{3}[\s.-]?\d{2}[\s.-]?\d{2}\b/g;

/** Emoji and their modifiers. MeLi rejects them. ©, ® and ™ are ordinary text. */
export const EMOJI = /(?![©®™])\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\u{FE0F}\u{20E3}\u{200D}]/gu;

/** Shortens at a word boundary. A single very long word is cut at the limit. */
export function fitTitle(text: string, limit = DEFAULT_TITLE_LIMIT): string {
  if (text.length <= limit) return text;
  const space = text.lastIndexOf(' ', limit);
  return text.slice(0, space > limit / 2 ? space : limit).replace(/[\s,;:/\-–+&(]+$/, '');
}

/** Removes prohibited words, URLs, phone numbers, email addresses, prices and emoji. Never cuts a word in half. */
export function sanitizeTitle(raw: string, limit = DEFAULT_TITLE_LIMIT): string {
  let text = raw ?? '';
  // Removing one fragment can join the two sides of another, so repeat until nothing changes.
  for (let previous = ''; text !== previous;) {
    previous = text;
    text = text
      .replace(/https?:\/\/\S+/gi, '')
      .replace(/\S+@\S+\.\S+/g, '')
      .replace(PHONES, '')
      .replace(MELI_FORBIDDEN_WORDS, '')
      .replace(/\$\s?[\d.,]+/g, '')
      .replace(EMOJI, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return fitTitle(text, limit);
}

/** Formats combo title for MeLi: ensures "Kit" or "Combo" prefix and removes prohibited words. */
export function sanitizeComboTitle(raw: string, limit = DEFAULT_TITLE_LIMIT): string {
  const cleaned = sanitizeTitle(raw, Infinity);
  if (!cleaned) return '';
  return fitTitle(/^(kit|combo)\b/i.test(cleaned) ? cleaned : `Kit ${cleaned}`, limit);
}

/** Checks whether a title has prohibited promotional words */
export function hasForbiddenWords(text: string): boolean {
  if (!text) return false;
  return /\b(oferta|descuento|gratis|promo|rebaja|sale|%off|envio gratis)\b/i.test(text);
}
