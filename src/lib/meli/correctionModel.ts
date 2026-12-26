/** Cálculos de la corrección en conjunto. Sin base de datos ni red, para el servidor y el panel. */
import type { MeliCategoryAttribute, MeliItemDetail } from './client';
import { editableFields, partNumber, type Fields } from './editorial';
import { plainText } from './listingText';
import { expectedCategory } from './partCategory';
import { LOGISTICS } from './priceModel';
import { formatCurrency } from '@/utils/formatCurrency';

/** Dato obligatorio de una sección, con el valor que ya se conoce. */
export type Need = { id: string; name: string; value: string; hint?: string; options?: string[]; units?: string[] };

export function needsOf(attrs: MeliCategoryAttribute[], values: Fields): Need[] {
  return editableFields(attrs).filter(a => a.tags?.required).map(a => ({ id:a.id, name:a.name, value:values[a.id]?.trim() ?? '',
    ...(a.hint && { hint:a.hint }),
    ...(['list','boolean'].includes(a.value_type) && a.values?.length && { options:a.values.map(v => v.name) }),
    ...(a.value_type === 'number_unit' && a.allowed_units?.length && { units:a.allowed_units.map(u => u.name) }) }));
}

// ─── Moderaciones ────────────────────────────────────────────────────────────

export type Moderation = { reason?: string; remedy?: string };
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const list = (value: unknown) => Array.isArray(value) ? value.filter(record) : [];

/** MeLi responde una lista con `wordings` por publicación y otra con `reason` y `remedy` por cuenta. */
export function readModeration(reply: unknown): Moderation | null {
  const notices = Array.isArray(reply) ? list(reply) : record(reply) ? (Array.isArray(reply.infractions) ? list(reply.infractions) : [reply]) : [];
  const texts = (kind: 'REASON' | 'REMEDY') => [...new Set(notices.flatMap(notice => [notice[kind.toLowerCase()],
    ...list(notice.wordings).filter(w => String(w.type).toUpperCase() === kind).map(w => w.value)])
    .flatMap(text => typeof text === 'string' && plainText(text) ? [plainText(text).replace(/\s+/g, ' ')] : []))].join(' ') || undefined;
  const reason = texts('REASON'), remedy = texts('REMEDY');
  return reason || remedy ? { reason, remedy } : null;
}

// ─── Vínculos entre la tienda y MeLi ─────────────────────────────────────────

const FILLER = new Set(['de', 'del', 'para', 'la', 'el', 'los', 'las', 'con', 'en', 'y', 'moto', 'original', 'bajaj']);
const words = (text: string) => new Set(text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/([a-z])(\d)/g, '$1 $2').replace(/(\d)([a-z])/g, '$1 $2').split(/[^a-z0-9]+/).filter(word => word && !FILLER.has(word)));

/** Parecido entre dos nombres, de 0 a 1. Compartir el modelo de moto no basta si la pieza es otra. */
export function likeness(a: string, b: string) {
  const [one, two] = [words(a), words(b)];
  const shared = [...one].filter(word => two.has(word)).length;
  const [part, other] = [expectedCategory(a), expectedCategory(b)];
  return shared / Math.max(1, Math.min(one.size, two.size)) * (part && other && part.id !== other.id ? 0.5 : 1);
}

const flat = (reference?: string | null) => (reference ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
/** Referencias con las que se publicó. */
export const referencesOf = (item: MeliItemDetail) => (item.attributes ?? []).filter(a => a.id === 'SELLER_SKU' || a.id === 'PART_NUMBER')
  .map(a => flat(a.value_name)).filter(Boolean);
export const itemName = (item: MeliItemDetail) => item.family_name || item.title;

/** Producto o kit de la tienda. `id` es su clave: «product:…» o «combo:…». */
export type StoreProduct = { id: string; name: string; sku: string | null; itemId: string | null };
export type Link = {
  itemId: string;
  /** crossed: está enlazada a otro producto. loose: existe en MeLi y ningún producto la tiene. */
  kind: 'crossed' | 'loose';
  /** Producto al que parece pertenecer. */
  productId: string;
  linkedTo?: string;
  sure: boolean;
};

export function findLinks(products: StoreProduct[], items: MeliItemDetail[]): Link[] {
  const owners = new Map(products.flatMap(p => p.itemId ? [[p.itemId, p]] : []));
  const byReference = new Map(products.flatMap(p => [flat(p.sku), flat(partNumber(p.sku))].filter(Boolean).map(ref => [ref, p])));
  const open = items.filter(item => item.status !== 'closed');
  const links = open.flatMap((item): Link[] => {
    const owner = owners.get(item.id), references = referencesOf(item);
    const found = references.map(ref => byReference.get(ref)).find(Boolean);
    if (owner) {
      if (found) return found.id === owner.id || references.includes(flat(owner.sku)) ? []
        : [{ itemId:item.id, kind:'crossed', productId:found.id, linkedTo:owner.id, sure:true }];
      if (likeness(itemName(item), owner.name) >= 0.5) return [];
    }
    if (found && !found.itemId) return [{ itemId:item.id, kind:'loose', productId:found.id, sure:true }];
    const [best] = products.filter(p => p !== owner && (owner || !p.itemId)).map(p => ({ p, score:likeness(itemName(item), p.name) }))
      .sort((a, b) => b.score - a.score);
    return best && best.score >= 0.8 ? [{ itemId:item.id, kind:owner ? 'crossed' : 'loose', productId:best.p.id, linkedTo:owner?.id, sure:false }] : [];
  });
  // Two listings for the same product: someone has to say which one stays.
  return links.map(link => links.some(other => other !== link && other.productId === link.productId) ? { ...link, sure:false } : link);
}

// ─── Lo que muestra el panel ─────────────────────────────────────────────────

export type Correction = {
  key: string; name: string; itemId: string | null; permalink?: string | null; status: string | null; sold: number;
  /** Sección donde está hoy. */
  from?: string;
  /** Sección propuesta. `name` llega cuando la propuso MeLi y no está en la lista de la tienda. */
  target: { id: string; sure: boolean; name?: string } | null;
  reason?: string;
  /** final: MeLi la dio de baja y no la devuelve a la venta. */
  review?: Moderation & { stage: string; final?: boolean };
  /** Datos obligatorios de la sección propuesta. null: falta elegirla o no se pudieron leer. */
  needs: Need[] | null;
  /** Motivo por el que todavía no se puede publicar. */
  problem?: string;
  /** Con qué saldría a la venta. `estimate` falta mientras no se pueda calcular el precio de MeLi. */
  offer?: { price: number; estimate?: number; stock: number };
};
export type LinkRow = { itemId: string; name: string; permalink?: string | null; status: string; kind: Link['kind']; sure: boolean;
  product?: StoreProduct; linkedTo?: StoreProduct };
export type Board = { blockers: Blocker[]; notes: string[]; right: number; wrong: Correction[]; review: Correction[]; missing: Correction[]; links: LinkRow[];
  /** Productos y kits sin publicación, para enlazar una que ya existe. */
  free: StoreProduct[] };
/** pending: MeLi no confirmó el resultado y hay que comprobarlo antes de repetir. again: MeLi no deja cambiarla, pero se puede publicar de nuevo. */
export type Outcome = { state: 'done' | 'refused' | 'pending'; text: string; itemId?: string; again?: boolean };

const count = (n: number, one: string, many: string) => n + ' ' + (n === 1 ? one : many);
/** Lo que hay en cada grupo, para leer junto a su número: ese número cuenta lo que se puede corregir. */
export const groupFacts = {
  wrong({ wrong }: Pick<Board, 'wrong'>) {
    const sure = wrong.filter(row => row.target?.sure).length;
    return count(sure, 'segura', 'seguras') + `, ${wrong.length - sure} por confirmar`;
  },
  missing: ({ missing }: Pick<Board, 'missing'>) => missing.filter(isReady).length + ' con los datos completos',
  links({ links }: Pick<Board, 'links'>) {
    const crossed = links.filter(link => link.kind === 'crossed').length, known = links.filter(link => link.product).length, alone = links.length - known;
    const fixable = [crossed && count(crossed, 'cambiada entre sí', 'cambiadas entre sí'), known > crossed && known - crossed + ' por unir'].filter(Boolean).join(', ');
    return (fixable || 'Nada por unir') + (alone ? `. Además, ${alone} sin repuesto` : '');
  },
  review: () => 'Con el motivo que da Mercado Libre',
};

/** Identifica una fila y lo que respondió MeLi. Si el producto cambia de publicación, la respuesta anterior ya no vale. */
export const rowId = (group: string, row: Correction | LinkRow) => [group, 'kind' in row ? '' : row.key, row.itemId ?? ''].join(' ');

/** Lo que una persona cambió en una fila: otra sección, con los datos que pide, y los valores que escribió. */
export type Edit = { target?: Correction['target']; needs?: Need[] | null; values?: Fields;
  /** No se pudo consultar qué pide la sección elegida. */
  error?: string };

export function withEdit(row: Correction, { target, needs, values = {} }: Edit = {}): Correction {
  const asked = target ? needs ?? null : row.needs;
  return { ...row, target:target ?? row.target, needs:asked && asked.map(need => ({ ...need, value:values[need.id] ?? need.value })) };
}
export const isReady = (row: Correction) => !row.problem && !!row.target && !!row.needs?.every(need => need.value.trim());
/** Lo que empieza marcado: está completo, no pide una decisión y MeLi todavía no contestó ni la dio de baja. */
export const startsPicked = (row: Correction | LinkRow, outcome?: Outcome) => !outcome
  && ('kind' in row ? row.sure && !!row.product : isReady(row) && !!row.target?.sure && !row.review?.final);

// ─── Envío, una por una ──────────────────────────────────────────────────────

/** Una publicación que MeLi cerró conserva su vínculo: publicar de nuevo es reemplazarla. */
export function correctionRequest(row: Correction, action: 'move' | 'publish' | 'replace') {
  const replaces = row.itemId && action !== 'move' ? { action:'replace', itemId:row.itemId } : { action };
  return { ...replaces, key:row.key, categoryId:row.target!.id, fields:Object.fromEntries((row.needs ?? []).map(need => [need.id, need.value.trim()])), confirm:true };
}
export const linkRequest = (row: LinkRow) => ({ action:'link', itemId:row.itemId, key:row.product!.id, linkedTo:row.linkedTo?.id ?? null,
  current:row.product!.itemId, confirm:true });

/** Envía cada corrección cuando termina la anterior. Devuelve el motivo si se detiene sola. */
export async function sendOneByOne<T>(list: T[], send: (item: T) => Promise<Outcome>, report: (item: T, outcome: Outcome) => void, stopped: () => boolean) {
  let unanswered = 0;
  for (const item of list) {
    if (stopped()) return;
    let halt = false;
    const outcome = await send(item).catch((error: Error & { status?: number }): Outcome => {
      halt = [401, 403, 429].includes(error.status ?? 0);
      return { state:error.status && error.status < 500 ? 'refused' : 'pending', text:error.message };
    });
    report(item, outcome);
    if (halt) return outcome.text;
    unanswered = outcome.state === 'pending' ? unanswered + 1 : 0;
    // Each publication without an answer has to be checked by hand, so do not pile them up.
    if (unanswered === 2) return 'Mercado Libre no confirmó las dos últimas. Consulta otra vez en unos minutos antes de seguir.';
  }
}

/** «12 publicados, 1 no se pudo, 7 sin enviar». */
export const summaryOf = ({ done, refused, pending }: Record<Outcome['state'], number>, left: number, [one, many]: readonly [string, string]) =>
  [done && `${done} ${done === 1 ? one : many}`, refused && `${refused} no se ${refused === 1 ? 'pudo' : 'pudieron'}`, pending && pending + ' sin confirmar',
    left && left + ' sin enviar'].filter(Boolean).join(', ');

// ─── Ajustes que impiden publicar ────────────────────────────────────────────

export type Blocker = { id: 'fixedCost' | 'logistics'; text: string; suggested?: string };

export function settingsBlockers(settings: { fixedCostMode: string; fixedCostCOP?: number; logisticType?: string | null }, items: MeliItemDetail[]): Blocker[] {
  const blockers: Blocker[] = [];
  if (!['operating', 'shipping'].includes(settings.fixedCostMode)) blockers.push({ id:'fixedCost',
    text:`Falta decir qué cubre el costo fijo${settings.fixedCostCOP ? ' de ' + formatCurrency(settings.fixedCostCOP) : ''} por venta. Sin eso no se puede calcular el precio.` });
  if (!settings.logisticType) {
    const types = items.flatMap(item => item.shipping?.logistic_type ?? []);
    const uses = (type: string) => types.filter(t => t === type).length;
    const [suggested] = [...new Set(types)].sort((a, b) => uses(b) - uses(a));
    blockers.push({ id:'logistics', suggested, text:'Falta elegir cómo entregas los paquetes de las publicaciones nuevas.' +
      (suggested ? ` ${uses(suggested)} de ${types.length} publicaciones de tu cuenta usan ${LOGISTICS[suggested] ?? suggested}.` : '') });
  }
  return blockers;
}
