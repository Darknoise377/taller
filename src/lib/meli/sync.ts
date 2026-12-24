/**
 * Synchronise products from our DB → Mercado Libre.
 *
 * - preparePublication / createListing: First-time publish (POST /items), for products and combos.
 * - syncProduct:    Smart upsert — publishes if not listed, updates if already listed.
 * - updateStockAndPrice: Called after a local sale to keep MeLi in sync.
 * - unpublishProduct: Close the listing on MeLi.
 */
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { meliApi, MeliApiError, type MeliItemPayload } from './client';
import { explainError } from './errors';
import { comboDescription, productDescription, readableTitle } from './listingText';
import { mapApiStatusToDb, parseMeliLiveStatus } from './listingStatus';
import { reportedCommission } from './orderAmounts';
import { priceBasis, comboBasis } from './priceModel';
import { officialPrice } from './officialPrice';
import { expectedCategory, kitCategory, SECTIONS } from './partCategory';
import { beforeHandoff } from './dispatch';
import { LISTING_REPLACED, saveOrder } from './inventory';
import { ChannelError, initialFields, publicationFields, warrantyOf, warrantyTerms, type Fields } from './editorial';
import type { Warranty } from './listingText';
import { DEFAULT_TITLE_LIMIT, sanitizeComboTitle } from '@/utils/meliSanitizer';

/** Nombre, ruta y límites de una categoría. Si MeLi no responde se usan los límites habituales. */
export async function categoryInfo(categoryId: string) {
  const detail = await meliApi.getCategory(categoryId).catch(() => null);
  return {
    name: detail?.name ?? null,
    path: detail?.path_from_root?.map(c => c.name).join(' > ') ?? null,
    titleLimit: detail?.settings?.max_title_length || DEFAULT_TITLE_LIMIT,
    pictureLimit: detail?.settings?.max_pictures_per_item || 12,
  };
}

// ─── Descripción publicada ───────────────────────────────────────────────────

/** Texto publicado, o null si la publicación todavía no tiene descripción. */
export async function publishedDescription(itemId: string): Promise<string | null> {
  try {
    const { plain_text, text } = await meliApi.getItemDescription(itemId) ?? {};
    return plain_text || text || '';
  } catch (error) {
    if (error instanceof MeliApiError && error.status === 404) return null;
    throw error;
  }
}

/** MeLi crea la descripción una sola vez y después solo admite reemplazarla. */
export async function writeDescription(itemId: string, plain_text: string, published: string | null) {
  if (published === null) await meliApi.createItemDescription(itemId, { plain_text });
  else await meliApi.updateItemDescription(itemId, { plain_text });
}

export type TextSync = 'approved' | 'added' | 'kept';
/** Solo la ficha aprobada reemplaza un texto publicado. La sugerencia se usa si no hay ninguno. */
async function syncDescription(itemId: string, approved: string | undefined, suggested: string): Promise<TextSync> {
  try {
    const published = await publishedDescription(itemId);
    if (!published?.trim()) {
      await writeDescription(itemId, approved ?? suggested, published);
      return approved ? 'approved' : 'added';
    }
    if (!approved || approved.trim() === published.trim()) return approved ? 'approved' : 'kept';
    await writeDescription(itemId, approved, published);
    return 'approved';
  } catch (error) {
    throw new ChannelError('La publicación se actualizó, pero no su descripción. ' + explainError(error));
  }
}

/** MeLi pide cargar la descripción después de crear la publicación. No debe deshacer una creación ya confirmada. */
async function completeDescription(itemId: string, text: string) {
  try {
    const published = await publishedDescription(itemId);
    if (!published?.trim()) await writeDescription(itemId, text, published);
  } catch (error) {
    console.warn('[meli/sync] description pending for ' + itemId + ':', error);
    return 'La publicación se creó sin descripción. Vuelve a sincronizar para completarla. ' + explainError(error);
  }
}

// ─── Publicar ────────────────────────────────────────────────────────────────

/** Sección y datos que una persona confirmó al publicar. */
export type Choice = { categoryId: string; fields: Fields };
/** Lo que mostraba la publicación que se reemplaza. */
type Published = { name: string; description: string | null; attributes: Fields };

/** Sección por el nombre de la pieza. Si el nombre no basta, la confirma una persona. */
function certainSection(name: string, kit: boolean) {
  const expected = (kit ? kitCategory : expectedCategory)(name);
  if (expected?.sure) return expected.id;
  throw new ChannelError(`Confirma la sección de «${name.trim()}» en la pestaña Corregir.` +
    (expected ? ` Por el nombre parece de «${SECTIONS[expected.id]}».` : ''));
}

/** Lo que la tienda ofrece de un producto o de un kit. */
async function offerOf(key: string) {
  const [kind, id] = key.split(':');
  if (kind === 'product') {
    const product = await prisma.product.findUniqueOrThrow({ where: { id } });
    if (product.stock <= 0) throw new Error('El producto no tiene existencias para publicar.');
    const photos = product.images?.length ? product.images : product.imageUrl ? [product.imageUrl] : [];
    if (!photos.length) throw new Error('El producto no tiene fotos. MeLi requiere al menos una.');
    return { part: product, kit: false, stock: product.stock, price: product.price, base: priceBasis(product.price, product.cost),
      listingType: product.meliListingType, photos, title: (limit: number) => readableTitle(product.name, limit),
      text: (warranty: Warranty) => productDescription(product, warranty) };
  }
  const combo = await prisma.combo.findUniqueOrThrow({ where: { id }, include: { items: { include: { product: true } } } });
  const stock = computeCompoundStock(combo.stock, combo.items), part = combo.items[0]?.product;
  if (stock <= 0) throw new Error(`No se puede publicar el combo "${combo.name}": el stock disponible compuesto es 0.`);
  const photos = combo.images?.length ? combo.images : combo.imageUrl ? [combo.imageUrl] : part.images;
  if (!photos.length) throw new Error(`El combo "${combo.name}" no tiene imágenes.`);
  return { part, kit: true, stock, price: combo.price, base: comboBasis(combo.price, combo.items), listingType: combo.meliListingType, photos,
    title: (limit: number) => comboTitle(combo, limit), text: (warranty: Warranty) => comboDescription(combo, warranty) };
}

/** Arma la publicación y comprueba sus datos sin enviar nada. La ficha aprobada manda sobre lo que estaba publicado. */
export async function preparePublication(key: string, choice?: Choice, published?: Published) {
  const offer = await offerOf(key);
  const sheet = await prisma.meliSheet.findUnique({ where: { key } });
  const categoryId = choice?.categoryId ?? sheet?.categoryId ?? certainSection(offer.part.name, offer.kit);
  const [quote, attrs, category] = await Promise.all([
    officialPrice(offer.base, offer.listingType, categoryId), meliApi.getCategoryAttributes(categoryId), categoryInfo(categoryId),
  ]);
  const values: Fields = { ...(!sheet && initialFields(attrs, offer.kit ? undefined : offer.part, offer.kit)), ...published?.attributes,
    ...(sheet?.attributes as Fields | undefined), ...choice?.fields };
  const attributes = publicationFields(attrs, values), warranty = warrantyOf(values);
  const payload = {
    // No enviar "title": la cuenta está en el modelo User Products, que lo rechaza (body.invalid_fields)
    family_name: sheet?.title ?? published?.name ?? offer.title(category.titleLimit),
    category_id: categoryId,
    price: quote.meliPrice,
    currency_id: 'COP',
    available_quantity: offer.stock,
    buying_mode: 'buy_it_now',
    condition: 'new',
    listing_type_id: quote.listingType,
    description: { plain_text: sheet?.description ?? (published?.description || offer.text(warranty)) },
    pictures: offer.photos.slice(0, category.pictureLimit).map(source => ({ source })),
    ...(attributes.length > 0 && { attributes }),
    sale_terms: warrantyTerms(warranty),
    shipping: { mode: 'me2', local_pick_up: true, free_shipping: quote.hasFreeShipping },
  } satisfies MeliItemPayload;
  return { key, payload, sheet, record: { meliPrice: quote.meliPrice, quote, syncedProductPrice: offer.price, syncedProductStock: offer.stock,
    meliCategoryId: categoryId, meliCategoryName: category.name, meliCategoryPath: category.path } };
}

async function createOnce(key: string, payload: MeliItemPayload, replaces?: string) {
  const [kind, id] = key.split(':');
  const where = kind === 'product' ? { productId: id } : { comboId: id };
  await prisma.$transaction(async tx => {
    await tx.meliPublicationGuard.create({ data: { key } });
    const current = await tx.meliListing.findUnique({ where });
    if (current?.meliItemId !== replaces) throw new ChannelError('La publicación ya existe');
  }).catch(error => {
    if (error.code === 'P2002') throw new ChannelError('Publicación en curso o pendiente de conciliación. Comprueba el vínculo en MeLi.');
    throw error;
  });
  try {
    const response = await meliApi.createItem(payload);
    await prisma.meliPublicationGuard.update({ where: { key }, data: { remoteId: response.id } });
    return response;
  } catch (error) {
    // Timeouts and server failures can happen AFTER a successful remote create.
    if (error instanceof MeliApiError && [400, 401, 403, 422, 429].includes(error.status)) {
      await prisma.meliPublicationGuard.delete({ where: { key } });
    }
    throw error;
  }
}

/** Crea la publicación una sola vez y guarda su vínculo. Con `replaces`, el vínculo pasa de la publicación anterior a la nueva. */
export async function createListing({ key, payload, sheet, record }: Awaited<ReturnType<typeof preparePublication>>, replaces?: string, actorId?: string) {
  const response = await createOnce(key, payload, replaces);
  const [kind, id] = key.split(':');
  await prisma.$transaction(async tx => {
    // Whatever is published from here stays synchronised. This goes first: editing the product marks it as changed.
    const pending = { where: { id, meliExport: false }, data: { meliExport: true } };
    await (kind === 'product' ? tx.product.updateMany(pending) : tx.combo.updateMany(pending));
    const data = { ...record, meliItemId: response.id, meliPermalink: response.permalink, status: mapApiStatusToDb(response.status), lastSyncAt: new Date() };
    if (replaces) {
      await tx.meliListing.update({ where: { meliItemId: replaces }, data: { ...data, priceGuard: null, priceBusyUntil: null, pausedByStock: false,
        meliVisitsTotal: null, meliVisitsCheckedAt: null } });
      await tx.auditLog.create({ data: { action: LISTING_REPLACED, method: 'POST', path: replaces, actorId, reason: JSON.stringify({ key, to: response.id }) } });
    } else await tx.meliListing.create({ data: { ...(kind === 'product' ? { productId: id } : { comboId: id }), ...data } });
    if (sheet && sheet.categoryId !== record.meliCategoryId) {
      await tx.meliSheet.update({ where: { key }, data: { categoryId: record.meliCategoryId, version: { increment: 1 } } });
    }
    await tx.meliPublicationGuard.delete({ where: { key } });
  });
  return { meliItemId: response.id, notice: await completeDescription(response.id, payload.description.plain_text) };
}

export const publishProduct = async (productId: string, choice?: Choice) => createListing(await preparePublication('product:' + productId, choice));
export const publishCombo = async (comboId: string, choice?: Choice) => createListing(await preparePublication('combo:' + comboId, choice));

const cop = (value: number) => '$' + Math.round(value).toLocaleString('es-CO');

async function updatePublished(listing: import('@prisma/client').MeliListing, stock: number,
  base: number, listingType: string, updatePrice: boolean, enabled = true, target = base) {
  const live = await meliApi.getItem(listing.meliItemId);
  if (!['active', 'paused'].includes(live.status)) {
    await prisma.meliListing.update({ where: { id: listing.id }, data: { status: mapApiStatusToDb(live.status) } });
    throw new ChannelError(`Publicación ${parseMeliLiveStatus(live)!.statusLabel.toLowerCase()} en Mercado Libre. Revísala en la pestaña Corregir.`);
  }
  const pause = stock === 0 || !enabled;
  const resume = !pause && listing.pausedByStock && live.status === 'paused'
    && (live.sub_status ?? []).every(reason => reason === 'out_of_stock');
  const sheet = updatePrice ? await prisma.meliSheet.findUnique({
    where:{key:listing.productId ? 'product:'+listing.productId : 'combo:'+listing.comboId},
  }) : null;
  if (sheet && live.category_id && live.category_id !== sheet.categoryId) {
    throw new ChannelError('La categoría cambió. Revisa la ficha antes de sincronizar el contenido.');
  }
  const quote = updatePrice && !pause && !listing.priceGuard
    ? await officialPrice(target, listingType, live.category_id ?? listing.meliCategoryId ?? '', live) : undefined;
  const status = pause ? 'paused' : resume ? 'active' : undefined;
  // A concurrent commercial sync must not undo a price approved in Plan.
  const lease = new Date(Date.now()+90000);
  if (quote) {
    const lock = await prisma.meliListing.updateMany({where:{id:listing.id,priceGuard:null,
      OR:[{priceBusyUntil:null},{priceBusyUntil:{lt:new Date()}}]},data:{priceBusyUntil:lease}});
    if (!lock.count) throw new ChannelError('Precio protegido o en proceso de actualización. Consulta Plan.');
  }
  try {
    const response = await meliApi.updateItem(listing.meliItemId, {
      available_quantity: enabled ? stock : 0,
      ...(quote && { price: quote.meliPrice }),
      ...(status && { status }),
    });
    // With price automation or a promotion MeLi answers 200 and keeps its own price.
    const kept = quote && typeof response?.price === 'number' && Math.abs(response.price - quote.meliPrice) >= 1
      && Math.abs((response.original_price ?? response.price) - quote.meliPrice) >= 1 ? response.price : undefined;
    await prisma.meliListing.update({
      where: { id: listing.id },
      data: {
        ...(quote && (kept == null ? { quote, meliPrice: quote.meliPrice, syncedProductPrice: base }
          : { quote: Prisma.DbNull, meliPrice: kept })),
        syncedProductStock: enabled ? stock : 0, lastSyncAt: new Date(),
        pausedByStock: pause && enabled && (live.status === 'active' || listing.pausedByStock),
        status: mapApiStatusToDb(response?.status ?? status ?? live.status),
      },
    });
    return { sheet, warning: quote && kept != null ? `MeLi dejó el precio en ${cop(kept)} en lugar de ${cop(quote.meliPrice)}. Revisa si la publicación tiene una promoción o precios automáticos.` : undefined };
  } finally {
    if (quote) await prisma.meliListing.updateMany({where:{id:listing.id,priceBusyUntil:lease},data:{priceBusyUntil:null}});
  }
}

// ─── Update price & stock on an existing listing ─────────────────────────────
export async function updateStockAndPrice(productId: string, updatePrice = true): Promise<TextSync | undefined> {
  const [product, listing] = await Promise.all([
    prisma.product.findUniqueOrThrow({ where: { id: productId } }),
    prisma.meliListing.findUnique({ where: { productId } }),
  ]);

  if (!listing) return; // Not published yet — nothing to update.

  const { sheet, warning } = await updatePublished(listing, product.stock, product.price, product.meliListingType, updatePrice, true, priceBasis(product.price, product.cost));
  if (!updatePrice) return;
  const text = await syncDescription(listing.meliItemId, sheet?.description, productDescription(product));
  if (warning) throw new ChannelError(warning);
  return text;
}

type SyncResult = { action: 'published' | 'updated'; text?: TextSync; notice?: string };
export async function syncProduct(productId: string): Promise<SyncResult> {
  const listing = await prisma.meliListing.findUnique({ where: { productId } });
  if (!listing) {
    const { notice } = await publishProduct(productId);
    return { action: 'published', notice };
  }
  return { action: 'updated', text: await updateStockAndPrice(productId) };
}

// ─── Bulk sync all products with meliExport = true ───────────────────────────
/** Process `items` in chunks of `size`, awaiting a `delayMs` pause between each chunk. */
async function runInBatches<T>(
  items: T[],
  size: number,
  delayMs: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  for (let i = 0; i < items.length; i += size) {
    const batch = items.slice(i, i + size);
    await Promise.all(batch.map(fn));
    if (i + size < items.length) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
}

type SyncError<K extends string> = Record<K, string> & { name: string; error: string };

export async function bulkSyncProducts(): Promise<{
  synced: number;
  errors: SyncError<'productId'>[];
}> {
  const products = await prisma.product.findMany({
    where: { meliExport: true, stock: { gt: 0 } },
    select: { id: true, name: true },
  });

  let synced = 0;
  const errors: SyncError<'productId'>[] = [];

  await runInBatches(products, 5, 1000, async ({ id, name }) => {
    try {
      await syncProduct(id);
      synced++;
    } catch (err) {
      errors.push({ productId: id, name, error: explainError(err) });
    }
  });

  return { synced, errors };
}

/** Sync only products marked for MeLi that are not published yet (or in ERROR). */
export async function bulkSyncPendingProducts(): Promise<{
  synced: number;
  errors: SyncError<'productId'>[];
}> {
  const products = await prisma.product.findMany({
    where: {
      meliExport: true,
      stock: { gt: 0 },
      OR: [{ meliListing: null }, { meliListing: { status: 'ERROR' } }],
    },
    select: { id: true, name: true },
  });

  let synced = 0;
  const errors: SyncError<'productId'>[] = [];

  await runInBatches(products, 5, 1000, async ({ id, name }) => {
    try {
      await syncProduct(id);
      synced++;
    } catch (err) {
      errors.push({ productId: id, name, error: explainError(err) });
    }
  });

  return { synced, errors };
}

// ─── Close listing on MeLi ───────────────────────────────────────────────────
/** Sync all combos marked for MeLi. */
export async function bulkSyncCombos(): Promise<{
  synced: number;
  errors: SyncError<'comboId'>[];
}> {
  const combos = await prisma.combo.findMany({
    where: { meliExport: true, isActive: true },
    select: { id: true, name: true },
  });

  let synced = 0;
  const errors: SyncError<'comboId'>[] = [];

  await runInBatches(combos, 3, 1200, async ({ id, name }) => {
    try {
      await syncCombo(id);
      synced++;
    } catch (err) {
      errors.push({ comboId: id, name, error: explainError(err) });
    }
  });

  return { synced, errors };
}

/** Sync only combos marked for MeLi that are pending publication (or in ERROR). */
export async function bulkSyncPendingCombos(): Promise<{
  synced: number;
  errors: SyncError<'comboId'>[];
}> {
  const combos = await prisma.combo.findMany({
    where: {
      meliExport: true,
      isActive: true,
      OR: [{ meliListing: null }, { meliListing: { status: 'ERROR' } }],
    },
    select: { id: true, name: true },
  });

  let synced = 0;
  const errors: SyncError<'comboId'>[] = [];

  await runInBatches(combos, 3, 1200, async ({ id, name }) => {
    try {
      await syncCombo(id);
      synced++;
    } catch (err) {
      errors.push({ comboId: id, name, error: explainError(err) });
    }
  });

  return { synced, errors };
}

/** Stock reconciliation runs even when automatic pricing needs a review. */
export async function bulkSyncAutoSchedule() {
  const errors: string[] = [];
  let syncedProducts = 0;
  let syncedCombos = 0;
  const listings = await prisma.meliListing.findMany({
    where: { status: { in: ['ACTIVE', 'PAUSED'] } },
    include: { product: { select: { stock: true } }, combo: { include: { items: { include: { product: { select: { stock: true } } } } } } },
    orderBy: { lastSyncAt: 'asc' },
  });
  const start = Date.now();
  for (const listing of listings) {
    if (Date.now() - start > 25000) break;
    try {
      if (listing.productId && listing.product && listing.product.stock !== listing.syncedProductStock) {
        await updateStockAndPrice(listing.productId, false);
        syncedProducts++;
      }
      if (listing.comboId && listing.combo) {
        const available = listing.combo.isActive ? computeCompoundStock(listing.combo.stock, listing.combo.items) : 0;
        if (available !== listing.syncedProductStock) {
          await updateComboStockAndPrice(listing.comboId, false);
          syncedCombos++;
        }
      }
    } catch {
      errors.push('Revisar inventario de ' + listing.meliItemId);
    }
  }
  return { syncedProducts, syncedCombos, errors };
}

export async function unpublishProduct(productId: string): Promise<void> {
  const listing = await prisma.meliListing.findUnique({ where: { productId } });
  if (!listing) return;

  await meliApi.closeItem(listing.meliItemId);

  await prisma.meliListing.update({
    where: { productId },
    data: { status: 'CLOSED', lastSyncAt: new Date() },
  });
}

/** Al borrar un producto o un kit se pierde su vínculo, y la publicación seguiría vendiendo sin inventario. */
export async function assertListingClosed(where: { productId: string } | { comboId: string }) {
  const listing = await prisma.meliListing.findUnique({ where });
  if (!listing || listing.status === 'CLOSED') return;
  const live = await meliApi.getItem(listing.meliItemId).catch(error => {
    if (error instanceof MeliApiError && error.status === 404) return null;
    throw new ChannelError('No se eliminó nada porque no se pudo comprobar la publicación ' + listing.meliItemId + '. ' + explainError(error));
  });
  if (live && live.status !== 'closed') throw new ChannelError('No se puede eliminar: sigue publicado en Mercado Libre (' +
    listing.meliItemId + '). Finaliza antes esa publicación para que no venda sin existencias.');
}

// ─── COMBO SYNC & PUBLISHING ──────────────────────────────────────────────────

export function computeCompoundStock(
  comboStock: number,
  items: Array<{ productId?: string; quantity: number; product?: { stock: number } | null }>,
): number {
  if (!items || items.length === 0) return 0;
  // Repeated lines for one part draw on the same physical balance.
  const parts = new Map<string | number, { needed: number; stock: number }>();
  for (const [index, line] of items.entries()) {
    if (!Number.isSafeInteger(line.quantity) || line.quantity <= 0) return 0;
    const key = line.productId ?? index;
    const stock = line.product?.stock ?? 0;
    const previous = parts.get(key);
    parts.set(key, { needed: (previous?.needed ?? 0) + line.quantity, stock: Math.min(stock, previous?.stock ?? stock) });
  }
  const itemCaps = Array.from(parts.values(), part => Math.floor(part.stock / part.needed));
  return Math.max(0, Math.min(comboStock, ...itemCaps));
}

/** Nombre sugerido para publicar un kit. */
export const comboTitle = (combo: { name: string; meliTitle?: string | null }, limit = DEFAULT_TITLE_LIMIT) =>
  readableTitle(sanitizeComboTitle(combo.meliTitle || combo.name, Infinity), limit);

export async function updateComboStockAndPrice(comboId: string, updatePrice = true): Promise<TextSync | undefined> {
  const [combo, listing] = await Promise.all([
    prisma.combo.findUniqueOrThrow({
      where: { id: comboId },
      include: {
        items: { include: { product: true } },
      },
    }),
    prisma.meliListing.findUnique({ where: { comboId } }),
  ]);

  if (!listing) return;

  const availableStock = computeCompoundStock(combo.stock, combo.items);
  const { sheet, warning } = await updatePublished(listing, availableStock, combo.price, combo.meliListingType, updatePrice, combo.isActive, comboBasis(combo.price, combo.items));
  if (!updatePrice) return;
  const text = await syncDescription(listing.meliItemId, sheet?.description, comboDescription(combo));
  if (warning) throw new ChannelError(warning);
  return text;
}

export async function syncCombo(comboId: string): Promise<SyncResult> {
  const listing = await prisma.meliListing.findUnique({ where: { comboId } });
  if (!listing) {
    const { notice } = await publishCombo(comboId);
    return { action: 'published', notice };
  }
  return { action: 'updated', text: await updateComboStockAndPrice(comboId) };
}

export async function unpublishCombo(comboId: string): Promise<void> {
  const listing = await prisma.meliListing.findUnique({ where: { comboId } });
  if (!listing) return;

  await meliApi.closeItem(listing.meliItemId);
  await prisma.meliListing.update({
    where: { comboId },
    data: { status: 'CLOSED', lastSyncAt: new Date() },
  });
}

export async function syncCombosContainingProduct(productId: string): Promise<void> {
  const combos = await prisma.combo.findMany({
    where: {
      meliExport: true,
      items: {
        some: { productId },
      },
    },
    select: { id: true },
  });

  for (const c of combos) {
    try {
      await updateComboStockAndPrice(c.id, false);
    } catch (e) {
      console.warn(`[meli/sync] Failed to resync combo ${c.id}:`, e);
    }
  }
}

// ─── Process a MeLi order: reduce stock, save record (idempotent) ─────────────
/** Best-effort: real shipping cost charged to the seller for this order's shipment. */
async function fetchRealShippingCost(order: import('./client').MeliOrderResponse): Promise<number | null> {
  if (!order.shipping?.id) return null;
  const shipmentId = String(order.shipping.id);
  try {
    // /shipments/{id}/costs is authoritative: receiver.cost is what the BUYER paid
    // (0 = free shipping for the buyer) and senders[0].cost is what the SELLER pays.
    // Do NOT use /shipments/{id}.order_cost: that field equals the order's total_amount,
    // not the shipping cost — reading it makes the Envío column show the gross amount.
    const costs = await meliApi.getShipmentCosts(shipmentId);
    if (costs.currency_id && costs.currency_id !== 'COP') return null;
    const senders = costs?.senders ?? [];
    const sellerId = order.seller?.id;
    const sender = senders.find(s => sellerId != null && s.user_id === sellerId)
      ?? (senders.length === 1 && (sellerId == null || senders[0].user_id == null) ? senders[0] : undefined);
    const sellerCost = sender?.cost;
    return typeof sellerCost === 'number' && Number.isFinite(sellerCost) && sellerCost >= 0 ? sellerCost : null;
  } catch (err) {
    console.warn(`[meli/order] Failed to fetch shipment cost for order ${order.id}:`, err);
    return null;
  }
}

export async function refreshMeliOrderCosts(meliOrderId: string) {
  const order = await meliApi.getOrder(meliOrderId);
  const realCommission = reportedCommission(order);
  const realShippingCost = await fetchRealShippingCost(order);
  if (realCommission != null || realShippingCost != null) {
    await prisma.meliOrder.update({ where: { meliOrderId }, data: {
      realCommission: realCommission ?? undefined, realShippingCost: realShippingCost ?? undefined,
    } });
  }
}

export async function processMeliOrder(meliOrderId: string) {
  const order = await meliApi.getOrder(meliOrderId);
  const account = await prisma.meliToken.findUnique({ where: { id: 1 }, select: { meliUserId: true } });
  if (String(order.id) !== meliOrderId || !account || String(order.seller?.id) !== account.meliUserId || order.currency_id !== 'COP') {
    throw new Error('No se pudo verificar la orden, la cuenta o la moneda');
  }
  let beforeDispatch = false;
  if (order.status === 'cancelled' && order.shipping?.id) {
    const shipment = await meliApi.getShipment(String(order.shipping.id)).catch(()=>null);
    const owner=shipment?.sender_id??shipment?.sender?.id;
    beforeDispatch = !!shipment && String(shipment.id)===String(order.shipping.id) &&
      (owner==null || String(owner)===account.meliUserId) && beforeHandoff(shipment);
  }
  return saveOrder(order, await fetchRealShippingCost(order), beforeDispatch);
}
