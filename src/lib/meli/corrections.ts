/** Corrección en conjunto: lee toda la cuenta, la compara con la tienda y aplica cada arreglo por separado. */
import { Prisma } from '@prisma/client';
import { prisma } from '@/lib/prisma';
import { auditProductCategory } from './categoryAudit';
import { meliApi, MeliApiError, type MeliCategoryAttribute, type MeliItemDetail } from './client';
import { findLinks, itemName, needsOf, readModeration, settingsBlockers, startsPicked, type Board, type Correction, type LinkRow, type Outcome } from './correctionModel';
import { attributesToSend, ChannelError, initialFields, issuesFor, liveListing, publishedFields, type Fields } from './editorial';
import { explainError, isAboutData } from './errors';
import { enqueueStock, LISTING_REPLACED } from './inventory';
import { ownItem } from './listingSheet';
import { describeSubStatuses, mapApiStatusToDb, parseMeliLiveStatus } from './listingStatus';
import { expectedCategory, kitCategory } from './partCategory';
import { comboBasis, priceBasis, quoteListing } from './priceModel';
import { getMeliConfig } from './pricing';
import { formatCurrency } from '@/utils/formatCurrency';
import { categoryInfo, computeCompoundStock, createListing, preparePublication, publishedDescription, type Choice } from './sync';

const HOUR = 3600000;
/** Sin permiso o sin cupo de consultas, seguir con las demás solo repite el rechazo. */
const denied = (error: unknown) => error instanceof MeliApiError && [401, 403, 429].includes(error.status);
/** Una lectura que falla no impide mostrar el resto. */
const orElse = <T>(value: T) => (error: unknown) => { if (denied(error)) throw error; return value; };
const missingItem = (error: unknown) => { if (error instanceof MeliApiError && error.status === 404) return undefined; throw error; };
const ownerOf = (key: string) => { const [kind, id] = key.split(':'); return kind === 'product' ? { productId: id } : { comboId: id }; };
const shortPath = (path: string) => path.replace(/^Accesorios para Vehículos > (?:Repuestos Motos y Cuatrimotos > )?/, '');

/** Varias consultas a la vez, sin pasar del ritmo que admite MeLi. */
async function each<T, R>(list: Iterable<T>, work: (item: T) => Promise<R>, size = 6) {
  const all = [...list], results: R[] = [];
  for (let i = 0; i < all.length; i += size) results.push(...await Promise.all(all.slice(i, i + size).map(work)));
  return results;
}

/** Productos y kits con su publicación. En un kit, `part` es el producto principal. */
async function readSources(key?: string) {
  const [kind, id] = key?.split(':') ?? [];
  const where = id ? { id } : {}, related = { meliListing: true, meliSheet: true }, orderBy = { name: 'asc' as const };
  const [products, combos] = await Promise.all([
    kind === 'combo' ? [] : prisma.product.findMany({ where, orderBy, include: related }),
    kind === 'product' ? [] : prisma.combo.findMany({ where, orderBy, include: { ...related, items: { include: { product: true } } } }),
  ]);
  return [
    ...products.map(p => ({ key: 'product:' + p.id, name: p.name, kit: false, part: p, stock: p.stock, price: p.price, base: priceBasis(p.price, p.cost), type: p.meliListingType,
      photos: p.images.length || Number(!!p.imageUrl), listing: p.meliListing, sheet: p.meliSheet })),
    ...combos.flatMap(({ items, ...c }) => items[0] ? [{ key: 'combo:' + c.id, name: c.name, kit: true, part: items[0].product,
      price: c.price, base: comboBasis(c.price, items), type: c.meliListingType,
      stock: c.isActive ? computeCompoundStock(c.stock, items) : 0, photos: c.images.length || Number(!!c.imageUrl) || items[0].product.images.length,
      listing: c.meliListing, sheet: c.meliSheet }] : []),
  ];
}
type Source = Awaited<ReturnType<typeof readSources>>[number];
async function readSource(key: string) {
  const [source] = await readSources(key);
  if (!source) throw new ChannelError('Ese repuesto o combo ya no existe en la tienda.');
  return source;
}

/** Datos obligatorios de una sección: los publicados, los de la ficha y los que ya tiene la tienda. */
function needsFor({ kit, part, sheet }: Source, attrs: MeliCategoryAttribute[], item?: MeliItemDetail) {
  const selling = item && item.status !== 'closed';
  return needsOf(attrs, { ...initialFields(attrs, kit ? undefined : part, kit), ...(item && liveListing(item, null, attrs).attributes),
    ...(!selling && sheet?.attributes as Fields | undefined) });
}

// ─── Lectura ─────────────────────────────────────────────────────────────────

async function readAccount(seller: string, linked: string[]) {
  const ids = new Set(linked), notes: string[] = [];
  let total = 1, complete = false;
  try {
    for (let offset = 0; offset < Math.min(total, 1000); offset += 50) {
      const page = await meliApi.accountItems(seller, offset);
      page.results.forEach(id => ids.add(id));
      total = page.paging?.total ?? 0;
    }
    complete = total <= 1000;
  } catch (error) { if (denied(error)) throw error; }
  if (!complete) notes.push('No se pudo leer la lista completa de tu cuenta. Pueden faltar publicaciones que no están unidas a un repuesto.');

  const all = [...ids], groups = Array.from({ length: Math.ceil(all.length / 20) }, (_, i) => all.slice(i * 20, i * 20 + 20));
  const entries = await each(groups, group => meliApi.compareItems(group).catch(orElse([])));
  const items = new Map(entries.flat().flatMap(({ code, body }) => code === 200 && body && String(body.seller_id) === seller ? [[body.id, body] as const] : []));
  const unread = linked.filter(id => !items.has(id)).length;
  if (unread) notes.push(unread === 1 ? 'Una publicación no se pudo leer en Mercado Libre. Se muestra con los últimos datos guardados.'
    : unread + ' publicaciones no se pudieron leer en Mercado Libre. Se muestran con los últimos datos guardados.');
  return { items, complete, notes };
}

export async function correctionBoard(seller: string): Promise<Board> {
  const [sources, settings, guards] = await Promise.all([readSources(), getMeliConfig(), prisma.meliPublicationGuard.findMany()]);
  const { items, complete, notes } = await readAccount(seller, sources.flatMap(s => s.listing ? [s.listing.meliItemId] : []));
  const live = (s: Source) => s.listing ? items.get(s.listing.meliItemId) : undefined;
  const closed = (s: Source) => (live(s)?.status ?? s.listing?.status.toLowerCase()) === 'closed';
  const linked = sources.filter(s => s.listing && !closed(s));
  const blockers = settingsBlockers(settings, [...items.values()]), priced = !blockers.some(b => b.id === 'fixedCost');

  // ── Links ──
  const products = sources.map(s => ({ id: s.key, name: s.name, sku: s.kit ? null : s.part.sku, itemId: s.listing && !closed(s) ? s.listing.meliItemId : null }));
  const byKey = new Map(products.map(p => [p.id, p])), taken = new Set(products.map(p => p.itemId));
  const found = new Map(findLinks(products, [...items.values()]).map(link => [link.itemId, link]));
  // MeLi created it and the store could not save it: the link is known.
  for (const { key, remoteId } of guards) if (remoteId && !taken.has(remoteId)) found.set(remoteId, { itemId: remoteId, kind: 'loose', productId: key, sure: true });
  const links = [...items.values()].flatMap((item): LinkRow[] => {
    const link = found.get(item.id);
    if (item.status === 'closed' || (!link && taken.has(item.id))) return [];
    return [{ itemId: item.id, name: itemName(item), permalink: item.permalink, status: parseMeliLiveStatus(item)!.statusLabel, kind: link?.kind ?? 'loose', sure: !!link?.sure,
      product: link && byKey.get(link.productId), linkedTo: link?.linkedTo ? byKey.get(link.linkedTo) : undefined }];
  });

  // ── Sections ──
  const categoryOf = (s: Source) => live(s)?.category_id ?? s.listing?.meliCategoryId;
  const saved = (s: Source) => categoryOf(s) === s.listing?.meliCategoryId && !!s.listing?.meliCategoryName;
  const unknown = new Set(linked.flatMap(s => saved(s) ? [] : categoryOf(s) ?? []));
  const details = new Map(await each(unknown, async id => [id, await categoryInfo(id)] as const));
  const place = (s: Source) => {
    const id = categoryOf(s) ?? '', { name, path } = saved(s) ? { name: s.listing!.meliCategoryName, path: s.listing!.meliCategoryPath } : details.get(id) ?? {};
    return { meliCategoryId: id, meliCategoryName: name, meliCategoryPath: path };
  };
  // What changed in MeLi is kept, so the other tabs show the same.
  await each(sources, async s => {
    const item = live(s);
    if (!s.listing || !item) return;
    const status = mapApiStatusToDb(item.status), where = closed(s) || saved(s) ? null : place(s);
    if (status === s.listing.status && !where?.meliCategoryName) return;
    await prisma.meliListing.update({ where: { id: s.listing.id }, data: { status, ...(item.status === 'active' && { pausedByStock: false }), ...(where?.meliCategoryName && where) } });
  });
  const moderated = (item?: MeliItemDetail) => !!item && (item.status === 'under_review' || !!item.tags?.includes('moderation_penalty'));
  const base = (s: Source) => { const item = live(s); return { key: s.key, name: s.name, itemId: s.listing?.meliItemId ?? null,
    permalink: item?.permalink ?? s.listing?.meliPermalink, status: item ? parseMeliLiveStatus(item)!.statusLabel : null, sold: item?.sold_quantity ?? 0 }; };

  const wrong: Correction[] = [], review: Correction[] = [], missing: Correction[] = [];
  // The section depends on the part. A listing of another product is checked when its link is right, and with a doubtful link a person confirms it.
  const astray = new Map(links.flatMap(link => link.kind === 'crossed' ? [[link.itemId, link.sure] as const] : []));
  const settled = linked.filter(s => !astray.get(s.listing!.meliItemId));
  for (const s of settled) {
    const where = place(s), audit = auditProductCategory({ productName: s.part.name, kit: s.kit, ...where });
    const row = { ...base(s), from: shortPath(where.meliCategoryPath || where.meliCategoryName || ''), needs: null };
    if (audit.needsCorrection) wrong.push({ ...row, reason: audit.reason, target: audit.targetId ? { id: audit.targetId, sure: !!audit.sure && !astray.has(s.listing!.meliItemId) } : null });
    else if (moderated(live(s))) review.push({ ...row, target: null });
  }
  for (const s of sources) {
    if (s.stock <= 0 || (s.listing && !closed(s))) continue;
    const expected = (s.kit ? kitCategory : expectedCategory)(s.part.name);
    const twin = links.find(link => link.kind === 'loose' && link.product?.id === s.key), guard = guards.find(g => g.key === s.key);
    missing.push({ ...base(s), needs: null, offer: { price: s.price, stock: s.stock, ...(priced && { estimate: quoteListing(s.base, settings, s.type).meliPrice }) },
      target: s.sheet ? { id: s.sheet.categoryId, sure: true } : expected && { id: expected.id, sure: expected.sure },
      problem: twin ? `Parece ser la publicación ${twin.itemId}, que ya está en tu cuenta. Únela en «Sin su repuesto».`
        : guard && (!complete || Date.now() - guard.createdAt.getTime() < HOUR) ? 'Quedó una publicación sin confirmar. Espera una hora y consulta otra vez.'
        : !s.photos ? 'Falta al menos una foto en la tienda.' : undefined });
  }

  // ── What each new section asks for, and why MeLi holds a listing ──
  const byRow = new Map(sources.map(s => [s.key, s]));
  // For a part the rules do not know, MeLi proposes the section and a person confirms it.
  await each([...wrong, ...missing].filter(row => !row.target), async row => {
    const [guess] = await meliApi.predictCategory(byRow.get(row.key)!.part.name).catch(orElse([]));
    if (guess) row.target = { id: guess.category_id, sure: false, name: guess.category_name };
  });
  const sections = new Map(await each(new Set([...wrong, ...missing].flatMap(r => r.target ? [r.target.id] : [])), async id =>
    [id, await meliApi.getCategoryAttributes(id).catch(orElse(null))] as const));
  for (const row of [...wrong, ...missing]) {
    const attrs = row.target && sections.get(row.target.id), source = byRow.get(row.key)!;
    row.needs = attrs ? needsFor(source, attrs, live(source)) : null;
  }
  await each([...wrong, ...review], async row => {
    const item = items.get(row.itemId!);
    if (!item || !moderated(item)) return;
    // This reading is an extra: without it the state is still shown.
    const notice = await meliApi.lastModeration(item.id).then(readModeration, () => null);
    row.review = { stage: describeSubStatuses(item.sub_status ?? [], item.tags ?? []) ?? 'Mercado Libre la está revisando',
      ...(item.sub_status?.includes('forbidden') && { final: true }), ...notice };
  });
  // Held listings do not sell, so they go first. Then the ones that need no decision.
  wrong.sort((a, b) => Number(!!b.review) - Number(!!a.review) || Number(!!b.target?.sure) - Number(!!a.target?.sure));
  missing.sort((a, b) => Number(startsPicked(b)) - Number(startsPicked(a)));
  return { blockers, notes, right: settled.length - wrong.length - review.length, wrong, review, missing, links,
    free: products.filter(p => !p.itemId) };
}

export async function sectionNeeds(key: string, categoryId: string, seller: string) {
  const source = await readSource(key);
  const [attrs, item] = await Promise.all([meliApi.getCategoryAttributes(categoryId),
    source.listing ? ownItem(source.listing.meliItemId, seller, true).catch(missingItem) : undefined]);
  return needsFor(source, attrs, item);
}

// ─── Cambio de sección ───────────────────────────────────────────────────────

export async function moveListing(key: string, { categoryId, fields }: Choice, seller: string, actorId?: string): Promise<Outcome> {
  const source = await readSource(key), itemId = source.listing?.meliItemId;
  if (!itemId) throw new ChannelError('Todavía no está publicado. Elige su sección en Corregir, en «Sin publicar».');
  const category = await meliApi.getCategory(categoryId);
  if (category.children_categories?.length || category.settings?.listing_allowed === false) {
    throw new ChannelError(`Mercado Libre no permite publicar en «${category.name}». Elige una sección más específica.`);
  }
  let live = await ownItem(itemId, seller, true);
  if (live.status === 'closed') throw new ChannelError('Mercado Libre cerró esta publicación. Publícalo de nuevo en la sección correcta.');
  const there = live.category_id === categoryId;
  if (!there) {
    const attrs = await meliApi.getCategoryAttributes(categoryId), names = Object.fromEntries(attrs.map(a => [a.id, a.name]));
    const now = liveListing(live, null, attrs).attributes, known: Fields = { ...initialFields(attrs, source.kit ? undefined : source.part, source.kit), ...fields };
    // MeLi checks the change against the data the new section requires, so what is missing goes in the same request.
    const added = Object.fromEntries(needsOf(attrs, now).flatMap(need => !need.value && known[need.id]?.trim() ? [[need.id, known[need.id].trim()]] : []));
    const issues = issuesFor(attrs.filter(a => a.tags?.required), { ...now, ...added });
    if (issues.length) throw new ChannelError('Completa lo que pide la sección nueva. ' + issues.join('. ') + '.');
    // Without a copy of what is published there is no way back, so nothing is sent if this fails.
    await prisma.auditLog.create({ data: { action: 'MELI_SECTION_MOVE', method: 'POST', path: itemId, actorId, reason: JSON.stringify({ key, from: live.category_id, to: categoryId,
      attributes: live.attributes?.map(({ id, value_id, value_name }) => ({ id, value_id, value_name })) }) } });
    const failure: unknown = await meliApi.updateItem(itemId, { category_id: categoryId,
      ...(Object.keys(added).length > 0 && { attributes: attributesToSend(live, attrs, added) }) }).then(() => null, error => error);
    if (denied(failure)) throw failure;
    // The reading decides: MeLi can answer well and change nothing, or change it and lose the answer.
    live = await ownItem(itemId, seller, true);
    if (live.category_id !== categoryId) {
      if (!failure) return { state: 'pending', again: true, text: 'Mercado Libre recibió el cambio, pero la publicación sigue en su sección anterior. Consulta otra vez en unos minutos. Si sigue igual, publícala de nuevo.' };
      if (!(failure instanceof MeliApiError) || failure.status >= 500) return { state: 'pending', text: explainError(failure) };
      const why = explainError(failure, names);
      return isAboutData(failure) ? { state: 'refused', text: why } : { state: 'refused', again: true, text: 'Mercado Libre no dejó moverla. ' + why };
    }
  }
  await prisma.meliListing.update({ where: { meliItemId: itemId }, data: { status: mapApiStatusToDb(live.status), meliCategoryId: categoryId, meliCategoryName: category.name,
    meliCategoryPath: category.path_from_root?.map(c => c.name).join(' > ') || category.name } });
  return { state: 'done', itemId, text: there ? 'Ya estaba en esta sección.' : 'Sección corregida.' + (source.sheet ? ' Revisa y guarda su ficha: los datos técnicos pueden ser distintos.' : '') };
}

// ─── Publicaciones nuevas ────────────────────────────────────────────────────

/** Libera un intento anterior que no dejó nada publicado: sin respuesta hace más de una hora, ya se vería en la cuenta. */
async function clearGuard(key: string) {
  const guard = await prisma.meliPublicationGuard.findUnique({ where: { key } });
  if (!guard) return;
  const { remoteId, createdAt } = guard;
  const item = remoteId ? await meliApi.getItem(remoteId).catch(missingItem) : undefined;
  if (remoteId ? item && item.status !== 'closed' : Date.now() - createdAt.getTime() < HOUR) throw new ChannelError(remoteId
    ? `Mercado Libre ya creó la publicación ${remoteId} para este repuesto. Únela en «Sin su repuesto».`
    : 'Este repuesto tiene una publicación sin confirmar. Espera una hora y consulta otra vez.');
  await prisma.meliPublicationGuard.deleteMany({ where: { key, createdAt } });
}
/** El registro solo queda cuando MeLi no dijo si la publicación existe. Un ChannelError ocurre antes de enviarla. */
const unconfirmed = async (key: string, error: unknown) => !(error instanceof ChannelError) && await prisma.meliPublicationGuard.count({ where: { key } }) > 0;

export async function publishMissing(key: string, choice: Choice): Promise<Outcome> {
  try {
    await clearGuard(key);
    const ready = await preparePublication(key, choice), { meliItemId, notice } = await createListing(ready);
    return { state: 'done', itemId: meliItemId, text: `Publicado a ${formatCurrency(ready.record.meliPrice)}.` + (notice ? ' ' + notice : '') };
  } catch (error) {
    if (denied(error)) throw error;
    return { state: await unconfirmed(key, error) ? 'pending' : 'refused', text: explainError(error) };
  }
}

/** Lo que ya leen los compradores, sin los datos que la sección nueva no acepta. */
async function publishedContent(item: MeliItemDetail, categoryId: string) {
  const [attrs, description] = await Promise.all([meliApi.getCategoryAttributes(categoryId), publishedDescription(item.id).catch(() => null)]);
  const live = liveListing(item, description, attrs);
  const attributes = Object.fromEntries(Object.entries(publishedFields(live))
    .filter(([id, value]) => !issuesFor(attrs.filter(a => a.id === id), { [id]: value }).length));
  return { name: live.name, description, attributes };
}

/** Cuando MeLi no deja cambiar la sección: otra publicación toma el lugar de la anterior, sin que las dos vendan a la vez. */
export async function replaceListing(key: string, itemId: string, choice: Choice, seller: string, actorId?: string): Promise<Outcome> {
  if ((await readSource(key)).listing?.meliItemId !== itemId) throw new ChannelError('La publicación cambió. Consulta otra vez antes de reemplazarla.');
  const old = await ownItem(itemId, seller, true).catch(missingItem);
  await clearGuard(key);
  let ready: Awaited<ReturnType<typeof preparePublication>>;
  try { ready = await preparePublication(key, choice, old && await publishedContent(old, choice.categoryId)); }
  catch (error) { if (denied(error)) throw error; return { state: 'refused', text: explainError(error) + ' No se cambió nada.' }; }

  const selling = old?.status === 'active';
  if (selling) await meliApi.pauseItem(itemId);
  let created: Awaited<ReturnType<typeof createListing>>;
  try { created = await createListing(ready, itemId, actorId); }
  catch (error) {
    const unsure = await unconfirmed(key, error);
    const back = selling && !unsure && await meliApi.resumeItem(itemId).then(() => true, () => false);
    if (denied(error)) throw error;
    return { state: unsure ? 'pending' : 'refused', text: explainError(error) + (!selling ? '' : back ? ' La publicación anterior sigue activa.'
      : ` La anterior (${itemId}) quedó pausada: ${unsure ? 'comprueba en Mercado Libre si la nueva ya existe antes de activarla' : 'actívala en Mercado Libre'}.`) };
  }
  const left = old && old.status !== 'closed' && await meliApi.closeItem(itemId).then(() => false, () => true);
  return { state: 'done', itemId: created.meliItemId, text: ['Publicado de nuevo en la sección correcta.', left && `La anterior (${itemId}) no se pudo cerrar: finalízala en Mercado Libre.`,
    created.notice].filter(Boolean).join(' ') };
}

// ─── Vínculos ────────────────────────────────────────────────────────────────

/** Enlaza una publicación con el producto o kit que vende. Si los dos tenían la del otro, se intercambian. */
export async function linkListing(input: { itemId: string; key: string; linkedTo: string | null; current: string | null }, seller: string, actorId?: string): Promise<Outcome> {
  const { itemId, key, linkedTo, current } = input;
  const item = await ownItem(itemId, seller), { name } = await readSource(key);
  const [row, own] = await Promise.all([prisma.meliListing.findUnique({ where: { meliItemId: itemId } }), prisma.meliListing.findUnique({ where: ownerOf(key) })]);
  const rowKey = row && (row.productId ? 'product:' + row.productId : 'combo:' + row.comboId);
  if (rowKey === key) return { state: 'done', itemId, text: 'Ya estaba unida a ese repuesto.' };
  // A product whose listing MeLi closed is shown without one.
  const active = own && ((await meliApi.getItem(own.meliItemId).catch(missingItem))?.status ?? 'closed') !== 'closed' ? own.meliItemId : null;
  if (rowKey !== linkedTo || active !== current) throw new ChannelError('Esa publicación cambió. Consulta otra vez antes de corregirla.');
  if (active && !row) throw new ChannelError(`«${name}» ya tiene la publicación ${active}, que sigue publicada. Decide en Mercado Libre cuál se queda.`);
  const category = item.category_id ? await categoryInfo(item.category_id) : null;
  await prisma.$transaction(async tx => {
    // Price and stock were calculated for another product.
    const fresh = { quote: Prisma.DbNull, syncedProductPrice: null, syncedProductStock: null, priceGuard: null, priceBusyUntil: null };
    const nobody = { productId: null, comboId: null };
    if (row) {
      if (own) await tx.meliListing.update({ where: { id: own.id }, data: nobody });
      await tx.meliListing.update({ where: { id: row.id }, data: { ...nobody, ...ownerOf(key), ...fresh } });
      if (own) await tx.meliListing.update({ where: { id: own.id }, data: { productId: row.productId, comboId: row.comboId, ...fresh } });
    } else {
      const data = { meliItemId: itemId, meliPermalink: item.permalink, status: mapApiStatusToDb(item.status), meliPrice: item.price, ...fresh,
        meliCategoryId: item.category_id, meliCategoryName: category?.name, meliCategoryPath: category?.path, lastSyncAt: new Date() };
      if (own) {
        await tx.meliListing.update({ where: { id: own.id }, data: { ...data, pausedByStock: false, meliVisitsTotal: null, meliVisitsCheckedAt: null } });
        await tx.auditLog.create({ data: { action: LISTING_REPLACED, method: 'POST', path: own.meliItemId, actorId, reason: JSON.stringify({ key, to: itemId }) } });
      } else await tx.meliListing.create({ data: { ...ownerOf(key), ...data } });
    }
    const keys = [key, ...(linkedTo ? [linkedTo] : [])], ids = (kind: string) => keys.flatMap(k => k.startsWith(kind + ':') ? [k.slice(kind.length + 1)] : []);
    await tx.product.updateMany({ where: { id: { in: ids('product') }, meliExport: false }, data: { meliExport: true } });
    await tx.combo.updateMany({ where: { id: { in: ids('combo') }, meliExport: false }, data: { meliExport: true } });
    await tx.meliPublicationGuard.deleteMany({ where: { key } });
    await tx.auditLog.create({ data: { action: 'MELI_LISTING_LINKED', method: 'POST', path: itemId, actorId, reason: JSON.stringify(input) } });
    await enqueueStock(tx, ids('product'), ids('combo'));
  });
  return { state: 'done', itemId, text: 'Quedó unida a su repuesto. Las unidades se envían en unos minutos. Revisa el precio en Publicaciones.' };
}
