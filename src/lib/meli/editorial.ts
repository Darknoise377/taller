import type { MeliCategoryAttribute, MeliItemDetail, MeliValue, ChannelQuestion, Compatibility, Campaign } from './client';
import { DEFAULT_TITLE_LIMIT, EMOJI, sanitizeTitle } from '@/utils/meliSanitizer';
import { DEFAULT_WARRANTY, WARRANTY_TYPES, warrantyText, type Warranty } from './listingText';

export type Fields = Record<string,string>;
export type Sheet = { title: string; description: string; categoryId: string; attributes: Fields; version: number };
/** Lo que hoy muestra MeLi. `description` es null cuando no se pudo leer. */
export type LiveListing = { itemId: string; name: string; title: string; family: boolean; status: string; permalink?: string;
  description: string | null; attributes: Fields; warranty: Warranty; pictures: { id: string; url: string; size?: string }[];
  sold: number; catalog: boolean; variations: boolean };
export type SheetDetail = Sheet & { name: string; itemId: string | null; fields: MeliCategoryAttribute[]; stock: number;
  categoryName: string | null; categoryChanged: boolean; titleLimit: number; pictureLimit: number;
  /** Fotos de la tienda y, de ellas, las que ya se enviaron desde la ficha. */
  photos: string[]; sentPhotos: string[]; suggested: { title: string; description: string };
  live: LiveListing | null; stamp: string | null };
export type Change = { id: string; label: string; before: string; after: string; warning?: string; blocked?: string };
export type PushState = 'applied' | 'pending' | 'refused' | 'unconfirmed';
export type PushResult = { id: string; label: string; state: PushState; reason?: string };
export type FitReport = { pending: boolean; incomplete: boolean; universal: boolean; products: Compatibility[];
  itemId: string; catalogId: string | null; available: boolean };

export class ChannelError extends Error {}
export function validBarcode(value: string) {
  if (!/^(?:\d{8}|\d{12,14})$/.test(value) || /^(\d)\1+$/.test(value)) return false;
  const digits = value.split('').reverse().map(Number);
  return digits.reduce((s,d,i) => s + d * (i % 2 ? 3 : 1), 0) % 10 === 0;
}

// ─── Datos técnicos ──────────────────────────────────────────────────────────

const IDENTITY = ['GTIN','EMPTY_GTIN_REASON','SELLER_SKU'];
const PACKAGE = /^SELLER_PACKAGE_(?:HEIGHT|WIDTH|LENGTH|WEIGHT)$/;
const locked = (a: MeliCategoryAttribute) => !!(a.tags?.read_only || a.tags?.fixed || a.tags?.inferred);
const choices = (a: MeliCategoryAttribute) => ['list','boolean'].includes(a.value_type) && a.values?.length ? a.values : null;

/** Datos que se pueden cargar. MeLi oculta en su formulario algunos que sí recibe por la API, como el SKU. */
export function editableFields(attrs: MeliCategoryAttribute[]) {
  return attrs.filter(a => !locked(a) && a.value_type !== 'picture_id' &&
    (!a.tags?.hidden || a.tags.required || IDENTITY.includes(a.id) || PACKAGE.test(a.id)));
}

export function fieldGroups(attrs: MeliCategoryAttribute[]) {
  const groups = [
    { title:'Obligatorios', fields:[] as MeliCategoryAttribute[] },
    { title:'Características que revisa el comprador', fields:[] as MeliCategoryAttribute[] },
    { title:'Identificación', fields:[] as MeliCategoryAttribute[] },
    { title:'Paquete de envío', fields:[] as MeliCategoryAttribute[] },
  ];
  for (const a of editableFields(attrs))
    groups[a.tags?.required ? 0 : IDENTITY.includes(a.id) ? 2 : PACKAGE.test(a.id) ? 3 : 1].fields.push(a);
  return groups.filter(g => g.fields.length);
}

/** Código del fabricante que trae la referencia de la tienda. Un código de barras o un texto no lo son. */
export function partNumber(reference?: string | null) {
  const text = reference?.trim() ?? '';
  if (/^(?=.*\d)[A-Z0-9][A-Z0-9./-]{2,}$/i.test(text)) return validBarcode(text) ? undefined : text;
  // «CULATA PULSAR 200 NS 36JL0189»: long and with four digits, so it is not a model or a viscosity.
  return text.split(/[^A-Z0-9-]+/i).find(word => word.length > 6 && (word.match(/\d/g)?.length ?? 0) > 3 && !validBarcode(word));
}

export function initialFields(attrs: MeliCategoryAttribute[], product?: { brand?: string | null; sku?: string | null }, kit = false) {
  const result: Fields = {};
  for (const a of editableFields(attrs)) {
    if (a.id === 'BRAND' && product?.brand) result[a.id] = product.brand.trim();
    if (a.id === 'SELLER_SKU' && product?.sku) result[a.id] = product.sku.trim();
    const code = a.id === 'PART_NUMBER' ? partNumber(product?.sku) : undefined;
    if (code) result[a.id] = code;
    const pack = kit && a.id === 'EMPTY_GTIN_REASON' ? a.values?.find(v => /\bkit\b/i.test(v.name)) : undefined;
    if (pack) result[a.id] = pack.name;
  }
  return result;
}

/** Datos que una propuesta automática puede completar. Marca, modelo, referencias y códigos los confirma una persona. */
export const suggestible = (a: MeliCategoryAttribute) =>
  !/^(?:BRAND|MODEL|LINE|PART_NUMBER|OEM|MPN|GTIN|ORIGIN|EMPTY_|SELLER_)/.test(a.id);

/** Los datos que admiten varios valores se escriben separados por comas. */
export function valuesOf(a: MeliCategoryAttribute, value: string) {
  const text = value.trim();
  if (!a.tags?.multivalued || a.values?.some(v => v.name === text)) return text ? [text] : [];
  // In numbers a comma can also be the decimal mark.
  return text.split(a.value_type.startsWith('number') ? /\s*,\s+/ : /\s*,\s*/).filter(Boolean);
}

/** Problemas que impiden guardar. Los valores que MeLi ya tiene publicados no se cuestionan. */
export function issuesFor(attrs: MeliCategoryAttribute[], values: Fields, live?: Fields) {
  const issues: string[] = [];
  for (const a of editableFields(attrs)) {
    const v = values[a.id]?.trim(), published = live?.[a.id];
    if (!v) { if (a.tags?.required && (!live || published)) issues.push('Falta ' + a.name); continue; }
    if (v === published) continue;
    const parts = valuesOf(a,v), options = choices(a);
    if (parts.some(p => p.length > (a.value_max_length ?? 255))) issues.push('Acorta ' + a.name);
    if (a.id === 'GTIN' && !parts.every(validBarcode)) issues.push('Verifica el código de barras y su dígito de control');
    if (options && !parts.every(p => options.some(x=>x.name===p)))
      issues.push('Elige una opción válida para ' + a.name);
    if (a.value_type === 'number' && !parts.every(p => /^-?\d+(?:[.,]\d+)?$/.test(p))) issues.push('Verifica el número en ' + a.name);
    if (a.value_type === 'number_unit' && !parts.every(p => {
      const match = p.match(/^(\d+(?:[.,]\d+)?)\s*([^\d.,\s].*)$/);
      return match && (!a.allowed_units?.length || a.allowed_units.some(u=>u.name === match[2].trim()));
    })) issues.push('Verifica el valor y la unidad de ' + a.name);
  }
  const time = values.WARRANTY_TIME?.trim(), type = values.WARRANTY_TYPE;
  if (time && time !== live?.WARRANTY_TIME && !/^\d{1,3} (?:días?|mes(?:es)?|años?)$/.test(time)) issues.push('Escribe la garantía como «90 días», «6 meses» o «1 año»');
  if (type && type !== live?.WARRANTY_TYPE && !WARRANTY_TYPES.includes(type)) issues.push('Elige el tipo de garantía');
  return issues;
}

/** Datos vacíos que conviene completar. No impiden guardar. */
export function pendingFields(attrs: MeliCategoryAttribute[], values: Fields) {
  return editableFields(attrs).filter(a => !values[a.id]?.trim() && !PACKAGE.test(a.id) &&
    // A barcode and the reason for not having one exclude each other.
    !(a.id === 'EMPTY_GTIN_REASON' && values.GTIN?.trim()) && !(a.id === 'GTIN' && values.EMPTY_GTIN_REASON?.trim()));
}

export function publicText(text: string) {
  return !/(https?:\/\/|www\.|[\w.+-]+@[\w.-]+\.\w+|wa\.me\/|whats?app|\b(?:3\d{2}[\s.-]?\d{3}[\s.-]?\d{4})\b|<[^>]+>)/i.test(text);
}
export function checkCopy(title: string, description: string, limit = DEFAULT_TITLE_LIMIT, live?: Pick<LiveListing,'name'|'description'> | null) {
  if (title !== live?.name && (!title || sanitizeTitle(title,limit) !== title || !publicText(title)))
    throw new ChannelError(`Usa un nombre de hasta ${limit} caracteres sin promociones, precios, símbolos ni contacto.`);
  if (description !== live?.description && (!description.trim() || !publicText(description) || description.search(EMOJI) >= 0))
    throw new ChannelError('Revisa la descripción. Usa texto sin enlaces, HTML, emojis ni contacto.');
}

const toValue = (a: MeliCategoryAttribute | undefined, id: string, value: string): MeliValue => {
  const option = a && choices(a)?.find(v => v.name === value);
  return { id, ...(option && { value_id:option.id }), value_name:value };
};

export function publicationFields(attrs: MeliCategoryAttribute[], values: Fields) {
  const issues = issuesFor(attrs,values);
  if (issues.length) throw new ChannelError('Completa los datos en Fichas. ' + issues.join(' · '));
  return editableFields(attrs).flatMap(a => values[a.id]?.trim() ? [toValue(a,a.id,values[a.id].trim())] : []);
}

export function warrantyOf(values: Fields): Required<Warranty> {
  return { WARRANTY_TYPE:values.WARRANTY_TYPE?.trim() || DEFAULT_WARRANTY.WARRANTY_TYPE,
    WARRANTY_TIME:values.WARRANTY_TIME?.trim() || DEFAULT_WARRANTY.WARRANTY_TIME };
}
export function warrantyTerms(warranty: Required<Warranty>): MeliValue[] {
  return [{ id:'WARRANTY_TYPE', value_name:warranty.WARRANTY_TYPE }, { id:'WARRANTY_TIME', value_name:warranty.WARRANTY_TIME }];
}

// ─── Comparación con la publicación ──────────────────────────────────────────

type ItemValue = NonNullable<MeliItemDetail['attributes']>[number];
const textOf = (a?: ItemValue) => a?.values && a.values.length > 1
  ? a.values.map(v => v.name?.trim()).filter(Boolean).join(', ') : a?.value_name?.trim() ?? '';

export function liveListing(item: MeliItemDetail, description: string | null, attrs: MeliCategoryAttribute[]): LiveListing {
  const term = (id: string) => item.sale_terms?.find(t => t.id === id)?.value_name?.trim() || undefined;
  return { itemId:item.id, name:item.family_name || item.title, title:item.title, family:!!item.family_name, status:item.status,
    permalink:item.permalink, description,
    attributes:Object.fromEntries(editableFields(attrs).flatMap(f => {
      const value = textOf(item.attributes?.find(a => a.id === f.id));
      return value ? [[f.id,value]] : [];
    })),
    warranty:{ WARRANTY_TYPE:term('WARRANTY_TYPE'), WARRANTY_TIME:term('WARRANTY_TIME') },
    pictures:(item.pictures ?? []).map(p => ({ id:p.id, url:p.secure_url || p.url || '', size:p.max_size || p.size })),
    sold:item.sold_quantity ?? 0, catalog:!!item.catalog_listing, variations:!!item.variations?.length };
}

/** Atributos y garantía publicados, con los mismos nombres que usa la ficha. */
export function publishedFields(live: LiveListing): Fields {
  const { WARRANTY_TYPE, WARRANTY_TIME } = live.warranty;
  return { ...live.attributes, ...(WARRANTY_TYPE && { WARRANTY_TYPE }), ...(WARRANTY_TIME && { WARRANTY_TIME }) };
}

const flat = (text: string) => text.replace(/\r\n?/g,'\n').trim();

/** Diferencias entre la ficha y la publicación. Lo que la ficha no menciona se deja como está. */
export function changesOf(attrs: MeliCategoryAttribute[], live: LiveListing, sheet: Pick<Sheet,'title'|'description'|'attributes'>): Change[] {
  const changes: Change[] = [];
  const catalog = live.catalog ? 'MeLi toma este dato del producto de catálogo.' : undefined;
  if (sheet.title.trim() !== live.name.trim()) changes.push({ id:'title', label:'Nombre', before:live.name, after:sheet.title.trim(), blocked:catalog,
    warning:live.sold ? 'Ya tiene ventas. MeLi suele rechazar el cambio de nombre en ese caso.' : undefined });
  for (const a of editableFields(attrs)) {
    const before = live.attributes[a.id] ?? '', after = sheet.attributes[a.id]?.trim() ?? before;
    if (valuesOf(a,before).join() !== valuesOf(a,after).join()) changes.push({ id:a.id, label:a.name, before, after, blocked:catalog,
      ...(a.id === 'BRAND' && before && { warning:'Cambiar la marca puede separar la publicación de otras del mismo producto.' }) });
  }
  const { WARRANTY_TYPE, WARRANTY_TIME } = live.warranty;
  const warranty = warrantyOf(sheet.attributes);
  if ((sheet.attributes.WARRANTY_TYPE || sheet.attributes.WARRANTY_TIME) && (WARRANTY_TYPE !== warranty.WARRANTY_TYPE || WARRANTY_TIME !== warranty.WARRANTY_TIME))
    changes.push({ id:'warranty', label:'Garantía', before:WARRANTY_TYPE ? warrantyText(live.warranty) : '', after:warrantyText(warranty) });
  if (live.description == null) changes.push({ id:'description', label:'Descripción', before:'', after:sheet.description,
    blocked:'No se pudo leer la descripción publicada. Vuelve a comparar.' });
  else if (flat(live.description) !== flat(sheet.description))
    changes.push({ id:'description', label:'Descripción', before:live.description, after:sheet.description });
  return changes;
}

/** MeLi puede perder los datos que no se reenvían: van los publicados junto con los cambios. Un cambio vacío borra el dato. */
export function attributesToSend(item: MeliItemDetail, attrs: MeliCategoryAttribute[], changes: Fields): MeliValue[] {
  const fields = new Map(attrs.map(a => [a.id,a]));
  const kept = (item.attributes ?? []).filter(a => a.id && !(a.id in changes) && (a.value_name || a.value_id) &&
    !(fields.has(a.id) && locked(fields.get(a.id)!)));
  return [
    ...kept.map(a => a.values && a.values.length > 1 ? { id:a.id, value_name:textOf(a) }
      : { id:a.id, ...(a.value_id && { value_id:a.value_id }), value_name:a.value_name }),
    ...Object.entries(changes).map(([id,value]) => value ? toValue(fields.get(id),id,value) : { id, value_id:null, value_name:null }),
  ];
}

/** Datos que estaban publicados, no se pidió borrar y ya no aparecen. */
export function lostAttributes(before: MeliItemDetail, after: MeliItemDetail, changes: Fields) {
  const now = new Set((after.attributes ?? []).filter(a => a.value_name || a.value_id).map(a => a.id));
  return (before.attributes ?? []).filter(a => a.value_name && !(a.id in changes) && !now.has(a.id)).map(a => a.name || a.id);
}

export function validateAnswer(question: ChannelQuestion, seller: string, id: string, item: string, text: string) {
  if (!Number.isSafeInteger(question.id) || String(question.id) !== id || String(question.seller_id) !== seller ||
      question.item_id !== item || question.status !== 'UNANSWERED' || question.answer)
    throw new ChannelError('La pregunta ya cambió o pertenece a otra cuenta. Actualiza la bandeja.');
  if (!text.trim() || text.length > 2000 || !publicText(text)) throw new ChannelError('La respuesta requiere texto sin enlaces ni contacto externo.');
}
export function campaignFigures(campaign: Campaign) {
  const {clicks,prints,cost,total_amount: revenue} = campaign.metrics ?? {};
  const ratio = (a?: number,b?: number) => a != null && b != null && Number.isFinite(a) && Number.isFinite(b) && b>0 ? a/b : null;
  const ctr = ratio(clicks,prints), acos = ratio(cost,revenue);
  return { ctr:ctr == null ? null : ctr*100, acos:acos == null ? null : acos*100,
    cpc:ratio(cost,clicks), roas:ratio(revenue,cost) };
}
