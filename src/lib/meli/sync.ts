/**
 * Synchronise products from our DB → Mercado Libre.
 *
 * - publishProduct: First-time publish (POST /items).
 * - syncProduct:    Smart upsert — publishes if not listed, updates if already listed.
 * - updateStockAndPrice: Called after a local sale to keep MeLi in sync.
 * - unpublishProduct: Close the listing on MeLi.
 */
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { meliApi, MeliApiError, type MeliItemPayload } from './client';
import { explainError } from './errors';
import { comboDescription, productDescription, readableTitle } from './listingText';
import { mapApiStatusToDb } from './listingStatus';
import { reportedCommission } from './orderAmounts';
import { getMeliConfig } from './pricing';
import { priceBasis, comboBasis } from './priceModel';
import { officialPrice } from './officialPrice';
import { beforeHandoff } from './dispatch';
import { saveOrder } from './inventory';
import type { Product } from '@prisma/client';

import { ChannelError, initialFields, publicationFields, warrantyOf, warrantyTerms, type Fields } from './editorial';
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
type CategoryInfo = Awaited<ReturnType<typeof categoryInfo>>;

async function publicationData(key: string, categoryId: string, product?: Product) {
  const [sheet, attrs] = await Promise.all([
    prisma.meliSheet.findUnique({ where:{key} }), meliApi.getCategoryAttributes(categoryId),
  ]);
  if (sheet && sheet.categoryId !== categoryId) throw new ChannelError('La categoría cambió. Revisa y guarda la ficha antes de publicar.');
  const values = sheet ? sheet.attributes as Fields : initialFields(attrs,product,!product);
  const warranty = warrantyOf(sheet ? values : {});
  return { sheet, attributes: publicationFields(attrs,values), warranty };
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

// ─── Build a MeLi item payload from a local product ─────────────────────────

async function buildPayload(
  product: Product,
  categoryId: string,
  category: CategoryInfo,
): Promise<MeliItemPayload & { quote: Awaited<ReturnType<typeof officialPrice>> }> {
  const quote = await officialPrice(priceBasis(product.price, product.cost), product.meliListingType, categoryId);
  const { meliPrice, listingType, hasFreeShipping } = quote;

  const pictures =
    product.images?.length
      ? product.images.map((url) => ({ source: url }))
      : product.imageUrl
      ? [{ source: product.imageUrl }]
      : [];

  // Guard: MeLi requiere al menos 1 imagen
  if (pictures.length === 0) {
    throw new Error('El producto no tiene fotos. MeLi requiere al menos una.');
  }

  const {sheet, attributes, warranty} = await publicationData('product:' + product.id, categoryId, product);
  const title = sheet?.title ?? readableTitle(product.name, category.titleLimit);

  return {
    // No enviar "title": la cuenta está en el modelo User Products, que lo rechaza (body.invalid_fields)
    family_name: title,
    category_id: categoryId,
    price: meliPrice,
    currency_id: 'COP',
    available_quantity: product.stock,
    buying_mode: 'buy_it_now',
    condition: 'new',
    listing_type_id: listingType,
    description: { plain_text: sheet?.description ?? productDescription(product, warranty) },
    pictures: pictures.slice(0, category.pictureLimit),
    ...(attributes.length > 0 && { attributes }),
    sale_terms: warrantyTerms(warranty),
    shipping: {
      mode: 'me2',
      local_pick_up: true,
      free_shipping: hasFreeShipping,
    },
    // Campo interno — no lo recibe la API de MeLi, se stripea antes de enviar
    quote,
  };
}

const MOTO_TERMS = /moto|cuatriciclo|cuatrimoto|atv/i;
// Términos de rubros que sabemos NO son motos, para descartar predicciones obviamente erróneas
// (ej. "Repuestos Maquinaria Agrícola") cuando la categoría no declara VEHICLE_TYPE
const NON_MOTO_DOMAIN_TERMS = /agr[ií]cola|agro|tractor|marin|n[aá]utic|aeron|industrial/i;

/**
 * MeLi comparte el mismo árbol de categorías ("Repuestos Carros y Camionetas") entre piezas de
 * autos y de motos — el nombre del breadcrumb NO indica el rubro real. La fuente de verdad es el
 * atributo "VEHICLE_TYPE" (o similar) de la categoría: si existe y solo permite valores de auto
 * (Automóvil, Camioneta, SUV...) sin ninguna opción de moto, la categoría es exclusiva de carros.
 * Si no existe ese atributo, no podemos afirmar que sea de carros solo por el nombre del breadcrumb.
 */
async function categoryAllowsMoto(categoryId: string): Promise<boolean> {
  try {
    const attrs = await meliApi.getCategoryAttributes(categoryId);
    const vehicleTypeAttr = attrs.find(
      (a) => a.id === 'VEHICLE_TYPE' || a.name?.toLowerCase().includes('tipo de vehículo'),
    );
    if (!vehicleTypeAttr?.values?.length) return true; // sin distinción explícita de vehículo, no bloquear
    return vehicleTypeAttr.values.some((v) => MOTO_TERMS.test(v.name));
  } catch {
    return true; // si falla la consulta, no bloqueamos la predicción por esto
  }
}

// ─── Resolve MeLi category_id for a local product ───────────────────────────
export async function resolveCategoryId(product: Product): Promise<string> {
  const { categoryMap } = await getMeliConfig();
  const localCat = String(product.category).toLowerCase();

  const mappedCategoryId = categoryMap[localCat];
  if (mappedCategoryId) {
    // Validar el mapeo manual también: si el atributo VEHICLE_TYPE de esa categoría solo admite
    // carros (sin opción de moto), ignorarlo en vez de publicar mal una y otra vez
    if (await categoryAllowsMoto(mappedCategoryId)) return mappedCategoryId;
    console.warn(
      `[meli/sync] El mapeo de categoría para "${localCat}" (${mappedCategoryId}) es exclusivo de carros (VEHICLE_TYPE sin opción moto). Se ignora y se usa predicción automática. Corrige el mapeo en Ajustes > MeLi.`,
    );
  }

  // Usar predicción automática siempre que el mapa no tenga la categoría (o esté mal configurada)
  console.info(`[meli/sync] No valid mapping for ${localCat}, using auto-prediction`);
  
  // Auto-predict via MeLi API (best-effort)
  // MEJORA: Enriquecer el string de predicción para evitar malas categorizaciones (ej: Ventilador -> Electrodoméstico)
  try {
    const tagsContext = product.tags?.join(' ') || '';
    const categoryContext = product.category ? String(product.category) : '';
    const brandContext = (product as Product & { brand?: string | null }).brand || '';
    
        // Construimos un título falso súper descriptivo solo para el Predictor de Meli
    const enrichedPredictionString = `Repuestos Motos y Cuatrimotos ${categoryContext} ${brandContext} ${product.name} ${tagsContext}`.trim().replace(/\s+/g, ' ');
    
    console.info(`[meli/sync] Predicting category using enriched string: "${enrichedPredictionString.substring(0, 80)}..."`);
    const predictions = await meliApi.predictCategory(enrichedPredictionString);
    
    if (predictions.length > 0) {
      // 1) Descartar rubros obviamente ajenos (agro, náutica, industrial...) por nombre de dominio/categoría
      const domainCandidates = predictions.filter((p) => {
        const leafText = `${p.domain_id || ''} ${p.domain_name || ''} ${p.category_name || ''}`;
        return !NON_MOTO_DOMAIN_TERMS.test(leafText);
      });

      if (domainCandidates.length === 0) {
        throw new Error(
          `Ninguna categoría predicha para "${product.name}" pertenece al rubro de motos (candidatas: ${predictions.map((p) => p.category_name).join(', ')}). Configura la categoría manualmente en Ajustes de MeLi.`,
        );
      }

      // 2) Entre las candidatas plausibles, verificar contra la fuente de verdad: el atributo VEHICLE_TYPE
      const motoFlags = await Promise.all(domainCandidates.map((p) => categoryAllowsMoto(p.category_id)));
      const motoPredictions = domainCandidates.filter((_, i) => motoFlags[i]);

      if (motoPredictions.length === 0) {
        throw new Error(
          `Todas las categorías predichas para "${product.name}" son exclusivas de carros (VEHICLE_TYPE sin opción moto). Configura la categoría manualmente en Ajustes de MeLi.`,
        );
      }

      const finalCategoryId = motoPredictions[0].category_id;
      console.info(`[meli/sync] Predicted Category: ${finalCategoryId} (Domain: ${motoPredictions[0].domain_id})`);
      return finalCategoryId;
    }
  } catch (err) {
    // Preservar el error de categorización — es información accionable, no un fallo de red
    if (err instanceof Error && err.message.includes('rubro de motos')) throw err;
    if (err instanceof Error && err.message.includes('exclusivas de carros')) throw err;
    // ignore — caller must configure category map
  }

  throw new Error(
    `Falta una categoría de MeLi para «${localCat}». Configúrala en Ajustes.`,
  );
}

async function createOnce(key: string, payload: MeliItemPayload) {
  const [kind, id] = key.split(':');
  const where = kind === 'product' ? { productId: id } : { comboId: id };
  await prisma.$transaction(async tx => {
    await tx.meliPublicationGuard.create({ data: { key } });
    if (await tx.meliListing.findUnique({ where })) throw new Error('La publicación ya existe');
  }).catch(error => {
    if (error.code === 'P2002') throw new Error('Publicación en curso o pendiente de conciliación. Comprueba el vínculo en MeLi.');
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

const cop = (value: number) => '$' + Math.round(value).toLocaleString('es-CO');

async function updatePublished(listing: import('@prisma/client').MeliListing, stock: number,
  base: number, listingType: string, updatePrice: boolean, enabled = true, target = base) {
  const live = await meliApi.getItem(listing.meliItemId);
  if (!['active', 'paused'].includes(live.status)) {
    await prisma.meliListing.update({ where: { id: listing.id }, data: { status: mapApiStatusToDb(live.status) } });
    throw new Error('Publicación ' + live.status + '. Se conserva el vínculo para revisión.');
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

// ─── Publish a product for the first time ─────────────────────────────────────
export async function publishProduct(productId: string): Promise<{ meliItemId: string; notice?: string }> {
  const product = await prisma.product.findUniqueOrThrow({ where: { id: productId } });

  // Validar stock antes de intentar publicar
  if (product.stock <= 0) {
    throw new Error('El producto no tiene existencias para publicar.');
  }

  const categoryId = await resolveCategoryId(product);
  const category = await categoryInfo(categoryId);
  const payload = await buildPayload(product, categoryId, category);

  // Reusar el precio calculado en buildPayload para evitar inconsistencias de listingType
  const { quote, ...meliPayload } = payload;
  const { meliPrice } = quote;

  const key = 'product:' + productId;
  const response = await createOnce(key, meliPayload);

  await prisma.meliListing.create({
    data: {
      productId,
      meliItemId: response.id,
      meliPermalink: response.permalink,
      status: mapApiStatusToDb(response.status),
      meliPrice,
      quote,
      syncedProductPrice: product.price,
      syncedProductStock: product.stock,
      meliCategoryId: categoryId,
      meliCategoryName: category.name,
      meliCategoryPath: category.path,
      lastSyncAt: new Date(),
    },
  });

  await prisma.meliPublicationGuard.delete({ where: { key } });
  const notice = await completeDescription(response.id, meliPayload.description!.plain_text);
  return { meliItemId: response.id, notice };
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

export async function publishCombo(comboId: string): Promise<{ meliItemId: string; notice?: string }> {
  const combo = await prisma.combo.findUniqueOrThrow({
    where: { id: comboId },
    include: {
      items: {
        include: {
          product: true,
        },
      },
    },
  });

  const availableStock = computeCompoundStock(combo.stock, combo.items);
  if (availableStock <= 0) {
    throw new Error(`No se puede publicar el combo "${combo.name}": el stock disponible compuesto es 0.`);
  }

  const primaryProduct = combo.items[0]?.product;
  if (!primaryProduct) {
    throw new Error(`El combo "${combo.name}" no tiene repuestos asociados.`);
  }

  const categoryId = await resolveCategoryId(primaryProduct);
  const [{sheet, attributes, warranty}, category] = await Promise.all([
    publicationData('combo:' + combo.id, categoryId), categoryInfo(categoryId),
  ]);
  const title = sheet?.title ?? comboTitle(combo, category.titleLimit);
  const quote = await officialPrice(comboBasis(combo.price, combo.items), combo.meliListingType, categoryId);
  const { meliPrice, listingType, hasFreeShipping } = quote;

  const pictures =
    combo.images?.length
      ? combo.images.map((url) => ({ source: url }))
      : combo.imageUrl
      ? [{ source: combo.imageUrl }]
      : primaryProduct?.images?.length
      ? primaryProduct.images.map((url) => ({ source: url }))
      : [];

  if (pictures.length === 0) {
    throw new Error(`El combo "${combo.name}" no tiene imágenes.`);
  }

  const description = { plain_text: sheet?.description ?? comboDescription(combo, warranty) };

  const payload: MeliItemPayload = {
    family_name: title,
    category_id: categoryId,
    price: meliPrice,
    currency_id: 'COP',
    available_quantity: availableStock,
    buying_mode: 'buy_it_now',
    condition: 'new',
    listing_type_id: listingType,
    description,
    pictures: pictures.slice(0, category.pictureLimit),
    ...(attributes.length > 0 && { attributes }),
    sale_terms: warrantyTerms(warranty),
    shipping: {
      mode: 'me2',
      local_pick_up: true,
      free_shipping: hasFreeShipping,
    },
  };

  const key = 'combo:' + comboId;
  const response = await createOnce(key, payload);

  await prisma.meliListing.create({
    data: {
      comboId,
      meliItemId: response.id,
      meliPermalink: response.permalink,
      status: mapApiStatusToDb(response.status),
      meliPrice,
      quote,
      syncedProductPrice: combo.price,
      syncedProductStock: availableStock,
      meliCategoryId: categoryId,
      meliCategoryName: category.name,
      meliCategoryPath: category.path,
      lastSyncAt: new Date(),
    },
  });

  await prisma.meliPublicationGuard.delete({ where: { key } });
  const notice = await completeDescription(response.id, description.plain_text);
  return { meliItemId: response.id, notice };
}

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
