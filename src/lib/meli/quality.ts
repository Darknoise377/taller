/** Calidad de las publicaciones: pendientes de la tienda y puntaje oficial de MeLi. Funciones puras. */
import type { Performance } from './client';
import { DEFAULT_TITLE_LIMIT } from '@/utils/meliSanitizer';
import { isShouting } from './listingText';

export type TipKind = 'photos' | 'name' | 'text' | 'brand' | 'sheet';
export type Tip = { kind: TipKind; text: string; points: number };
export const TIP_LABELS: Record<TipKind, string> = {
  photos:'Fotos', name:'Nombre', text:'Descripción', brand:'Marca', sheet:'Ficha sin aprobar',
};

/** MeLi pide al menos tres fotos en su puntaje de calidad. */
export const MIN_PHOTOS = 3;
export const SHORT_TEXT = 200;

/** Pendientes que se ven con los datos de la tienda, sin consultar MeLi. */
export function localTips(row: { name: string; description: string; photos: number; brand?: string | null; combo: boolean;
  published: boolean; sheet?: { title: string; description: string } | null }): Tip[] {
  const tips: Tip[] = [];
  const add = (kind: TipKind, text: string, points: number) => tips.push({ kind, text, points });
  if (row.photos < MIN_PHOTOS) add('photos', row.photos ? `Solo ${row.photos} ${row.photos === 1 ? 'foto' : 'fotos'} en la tienda` : 'Sin fotos en la tienda', 4 - row.photos);
  const name = (row.sheet?.title ?? row.name).trim();
  // Until this phase every new listing was created with a name of at most 60 characters.
  if (!row.sheet && row.published && name.length > DEFAULT_TITLE_LIMIT) add('name', 'El nombre publicado pudo quedar cortado', 3);
  else if (isShouting(name)) add('name', 'Nombre en mayúsculas sostenidas', 1);
  const length = (row.sheet?.description ?? row.description).trim().length;
  if (length < SHORT_TEXT) add('text', length ? `Descripción corta: ${length} caracteres` : 'Sin descripción', length ? 2 : 3);
  if (!row.combo && !row.published && !row.sheet && !row.brand?.trim()) add('brand', 'Falta la marca para publicar', 2);
  if (!row.sheet) add('sheet', 'Sin ficha aprobada', 1);
  return tips;
}

/** Primero lo que tiene más pendientes y más visitas. */
export const priority = (tips: Tip[], visits?: number | null) =>
  tips.reduce((sum, tip) => sum + tip.points, 0) * ((visits ?? 0) + 10);

export type OfficialTip = { text: string; action?: string; link?: string; urgent: boolean };
export type Score = { itemId: string; score: number | null; level?: string; checkedAt?: string; tips: OfficialTip[]; note?: string };

/** Solo enlaces de MeLi: el texto viene de su API y se muestra como botón. */
export function meliLink(raw?: string) {
  try {
    const url = new URL(raw ?? '');
    return url.protocol === 'https:' && /(?:^|\.)mercadolibre\.com(?:\.[a-z]{2})?$/.test(url.hostname) ? url.href : undefined;
  } catch { return undefined; }
}

export function readPerformance(itemId: string, data: Performance): Score {
  const pending = (data.buckets ?? []).flatMap(bucket => bucket.variables ?? []).flatMap(variable =>
    (variable.rules ?? []).filter(rule => rule.status === 'PENDING').map(rule => ({
      text: (rule.wordings?.title || variable.title || '').trim(), action: rule.wordings?.label, link: meliLink(rule.wordings?.link),
      urgent: rule.mode === 'WARNING', left: 100 - (variable.score ?? 0),
    })));
  const seen = new Set<string>();
  const tips = pending.filter(tip => tip.text && !seen.has(tip.text) && seen.add(tip.text))
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || b.left - a.left)
    .map(({ text, action, link, urgent }) => ({ text, action, link, urgent }));
  const score = typeof data.score === 'number' && Number.isFinite(data.score) ? Math.round(Math.min(100, Math.max(0, data.score))) : null;
  return { itemId, score, level: data.level_wording || data.level, checkedAt: data.calculated_at, tips };
}
