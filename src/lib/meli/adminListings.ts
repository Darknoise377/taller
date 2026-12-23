import { prisma } from '@/lib/prisma';
import { meliApi, type MeliVisitsEntry } from './client';
import { parseMeliLiveStatus, getSyncState, type MeliSyncFilter } from './listingStatus';
import { getMeliConfig } from './pricing';
import { quoteListing, priceBasis, pricingKey } from './priceModel';
import { detectResyncReasons, needsResync } from './outOfSync';
import { auditProductCategory, type CategoryAuditResult } from './categoryAudit';

export type AdminMeliListingRow = {
  productId: string;
  productName: string;
  cost?: number | null;
  priceProtected?: boolean;
  quote?: unknown;
  productCategory?: string;
  basePrice: number;
  listingType: string;
  meliPrice: number;
  meliItemId?: string;
  meliPermalink?: string | null;
  localStatus?: string;
  lastSyncAt?: string;
  meliExport: boolean;
  stock: number;
  live: ReturnType<typeof parseMeliLiveStatus>;
  syncState: 'synced' | 'pending' | 'issues' | 'out_of_sync';
  resyncReasons: string[];
  meliVisitsTotal?: number | null;
  meliVisitsCheckedAt?: string | null;
  meliCategoryId?: string | null;
  meliCategoryName?: string | null;
  meliCategoryPath?: string | null;
  categoryAudit?: CategoryAuditResult;
};

function visitsDateRange(to: Date, days = 30): { from: string; to: string } {
  const from = new Date(to.getTime() - days * 24 * 60 * 60 * 1000);
  return {
    from: from.toISOString().slice(0, 10),
    to: to.toISOString().slice(0, 10),
  };
}

async function fetchLiveItemsMap(meliItemIds: string[]) {
  const map = new Map<string, ReturnType<typeof parseMeliLiveStatus>>();
  const categoryIdMap = new Map<string, string>();

  for (let i = 0; i < meliItemIds.length; i += 20) {
    const chunk = meliItemIds.slice(i, i + 20);
    try {
      const entries = await meliApi.getItemsByIds(chunk);
      for (const entry of entries) {
        if (entry.code !== 200 || !entry.body) continue;
        map.set(entry.body.id, parseMeliLiveStatus(entry.body));
        if (entry.body.category_id) categoryIdMap.set(entry.body.id, entry.body.category_id);
      }
    } catch (err) {
      console.warn('[meli/adminListings] multiget batch failed:', err);
    }
    if (i + 20 < meliItemIds.length) {
      await new Promise((r) => setTimeout(r, 300));
    }
  }

  return { statusMap: map, categoryIdMap };
}

async function fetchVisitsMap(meliItemIds: string[], checkedAt: Date) {
  const map = new Map<string, number>();
  if (meliItemIds.length === 0) return map;

  const { from, to } = visitsDateRange(checkedAt);

  // MeLi Colombia (MCO) visits endpoint only accepts 1 item per request
  for (let i = 0; i < meliItemIds.length; i++) {
    const itemId = meliItemIds[i];
    try {
      const entries = await meliApi.getItemsVisits([itemId], from, to);
      const list = Array.isArray(entries) ? entries : [];
      for (const row of list as MeliVisitsEntry[]) {
        if (row?.item_id && typeof row.total_visits === 'number') {
          map.set(row.item_id, row.total_visits);
        }
      }
    } catch (err) {
      console.warn(`[meli/adminListings] visits failed for ${itemId}:`, err);
    }
    // Throttle: avoid rate-limiting (MeLi allows ~10 req/s on free tier)
    if (i + 1 < meliItemIds.length) {
      await new Promise((r) => setTimeout(r, 120));
    }
  }

  return map;
}

export type AdminMeliListingsSummary = {
  total: number;
  synced: number;
  pending: number;
  issues: number;
  outOfSync: number;
  categoryIssues: number;
};

export function summarizeListings(items: AdminMeliListingRow[]): AdminMeliListingsSummary {
  return {
    total: items.length,
    synced: items.filter(i => i.meliItemId && i.syncState === 'synced').length,
    pending: items.filter((i) => i.syncState === 'pending').length,
    issues: items.filter((i) => i.syncState === 'issues').length,
    outOfSync: items.filter((i) => i.syncState === 'out_of_sync').length,
    categoryIssues: items.filter((i) => Boolean(i.categoryAudit?.needsCorrection)).length,
  };
}

export function filterBySyncState(
  items: AdminMeliListingRow[],
  filter: MeliSyncFilter,
): AdminMeliListingRow[] {
  if (filter === 'all') return items;
  if (filter === 'synced') {
    return items.filter((row) => Boolean(row.meliItemId) && row.syncState === 'synced');
  }
  if (filter === 'category_issue') {
    return items.filter((row) => Boolean(row.categoryAudit?.needsCorrection));
  }
  return items.filter((row) => row.syncState === filter);
}

/**
 * Loads catalog rows for admin MeLi page and optionally refreshes live status from MeLi API.
 */
export async function loadAdminMeliListings(options: {
  refreshLive?: boolean;
}): Promise<AdminMeliListingRow[]> {
  const products = await prisma.product.findMany({
    select: {
      id: true,
      name: true,
      price: true,
      cost: true,
      stock: true,
      category: true,
      updatedAt: true,
      meliExport: true,
      meliListingType: true,
      meliListing: {
        select: {
          meliItemId: true,
          status: true,
          meliPrice: true,
          priceGuard:true,
          quote: true,
          lastSyncAt: true,
          syncedProductPrice: true,
          syncedProductStock: true,
          meliVisitsTotal: true,
          meliVisitsCheckedAt: true,
          meliPermalink: true,
          meliCategoryId: true,
          meliCategoryName: true,
          meliCategoryPath: true,
        },
      },
    },
    orderBy: { name: 'asc' },
  });

  const meliItemIds = products
    .map((p) => p.meliListing?.meliItemId)
    .filter((id): id is string => Boolean(id));

  let liveMap = new Map<string, ReturnType<typeof parseMeliLiveStatus>>();
  let visitsMap = new Map<string, number>();
  const checkedAt = new Date();
  let categoryIdMap = new Map<string, string>();
  const categoryLabelMap = new Map<string, { name: string | null; path: string | null }>();

  if (options.refreshLive && meliItemIds.length > 0) {
    const [{ statusMap, categoryIdMap: liveCategoryIdMap }, visits] = await Promise.all([
      fetchLiveItemsMap(meliItemIds),
      fetchVisitsMap(meliItemIds, checkedAt),
    ]);
    liveMap = statusMap;
    visitsMap = visits;
    categoryIdMap = liveCategoryIdMap;

    // Descubrir el breadcrumb solo para category_ids nuevos o distintos a los ya guardados
    const categoryIdsToLookup = new Set<string>();
    for (const p of products) {
      const itemId = p.meliListing?.meliItemId;
      const liveCategoryId = itemId ? categoryIdMap.get(itemId) : undefined;
      if (liveCategoryId && liveCategoryId !== p.meliListing?.meliCategoryId) {
        categoryIdsToLookup.add(liveCategoryId);
      }
    }
    for (const categoryId of categoryIdsToLookup) {
      try {
        const detail = await meliApi.getCategory(categoryId);
        categoryLabelMap.set(categoryId, {
          name: detail.name ?? null,
          path: detail.path_from_root?.map((c) => c.name).join(' > ') ?? null,
        });
      } catch (err) {
        console.warn(`[meli/adminListings] category lookup failed for ${categoryId}:`, err);
      }
    }


    await Promise.all(
      products.map(async (p) => {
        const itemId = p.meliListing?.meliItemId;
        if (!itemId || !p.meliListing) return;

        const live = liveMap.get(itemId);
        const visits = visitsMap.get(itemId);
        const liveCategoryId = categoryIdMap.get(itemId);
        const categoryLabel = liveCategoryId ? categoryLabelMap.get(liveCategoryId) : undefined;

        await prisma.meliListing.update({
          where: { productId: p.id },
          data: {
            ...(live ? { status: live.dbStatus } : {}),
            ...(visits !== undefined
              ? { meliVisitsTotal: visits, meliVisitsCheckedAt: checkedAt }
              : {}),
            ...(liveCategoryId && liveCategoryId !== p.meliListing.meliCategoryId
              ? {
                  meliCategoryId: liveCategoryId,
                  meliCategoryName: categoryLabel?.name ?? null,
                  meliCategoryPath: categoryLabel?.path ?? null,
                }
              : {}),
          },
        });
      }),
    );
  }

  const meliConfig = await getMeliConfig();
  const rows: AdminMeliListingRow[] = [];

  for (const p of products) {
    const meliItemId = p.meliListing?.meliItemId;
    const live = meliItemId && liveMap.size > 0 ? liveMap.get(meliItemId) ?? null : null;
    const localStatus = p.meliListing?.status;

    let expectedMeliPrice: number | undefined;
    const basis = priceBasis(p.price, p.cost);
    const quote = p.meliListing?.quote as { pricingKey?: string; base?: number } | null;
    const currentQuote = quote && quote.pricingKey === pricingKey(meliConfig) && quote.base === basis ? quote : null;
    if (p.meliListing && !currentQuote && !p.meliListing.priceGuard) {
      try {
        expectedMeliPrice = quoteListing(basis, meliConfig, p.meliListingType).meliPrice;
      } catch {
        expectedMeliPrice = undefined;
      }
    }

    const resyncReasons = detectResyncReasons({
      productUpdatedAt: p.updatedAt,
      lastSyncAt: p.meliListing?.lastSyncAt,
      basePrice: p.price,
      stock: p.stock,
      meliItemId,
      storedMeliPrice: p.meliListing?.meliPrice,
      expectedMeliPrice,
      syncedProductPrice: p.meliListing?.syncedProductPrice,
      syncedProductStock: p.meliListing?.syncedProductStock,
      livePrice: live?.livePrice,
      liveStock: live?.availableQuantity,
    });

    let syncState = getSyncState({
      meliExport: p.meliExport,
      meliItemId,
      localStatus,
      live,
    });

    if (meliItemId && needsResync(resyncReasons) && syncState === 'synced') {
      syncState = 'out_of_sync';
    } else if (meliItemId && needsResync(resyncReasons) && syncState === 'issues') {
      // keep issues but reasons will show both
    } else if (meliItemId && needsResync(resyncReasons)) {
      syncState = 'out_of_sync';
    }

    const visitsFromRefresh =
      meliItemId && visitsMap.has(meliItemId) ? visitsMap.get(meliItemId)! : undefined;

    const meliCategoryId =
      (meliItemId && categoryIdMap.get(meliItemId)) || p.meliListing?.meliCategoryId || null;
    const meliCategoryName =
      (meliItemId &&
        categoryLabelMap.get(categoryIdMap.get(meliItemId) ?? '')?.name) ||
      p.meliListing?.meliCategoryName ||
      null;
    const meliCategoryPath =
      (meliItemId &&
        categoryLabelMap.get(categoryIdMap.get(meliItemId) ?? '')?.path) ||
      p.meliListing?.meliCategoryPath ||
      null;

    const configuredCategory =
      p.category && meliConfig.categoryMap
        ? (meliConfig.categoryMap as Record<string, string>)[String(p.category).toLowerCase()]
        : null;

    const categoryAudit = auditProductCategory({
      productCategory: p.category,
      meliCategoryId,
      meliCategoryName,
      meliCategoryPath,
      configuredCategoryId: configuredCategory,
    });

    rows.push({
      productId: p.id,
      productName: p.name,
      cost: p.cost,
      priceProtected:!!p.meliListing?.priceGuard,
      quote: currentQuote,
      productCategory: p.category,
      basePrice: p.price,
      listingType: p.meliListingType || meliConfig.defaultListingType,
      meliPrice: p.meliListing?.meliPrice ?? 0,
      meliItemId,
      meliPermalink: p.meliListing?.meliPermalink ?? null,
      localStatus,
      lastSyncAt: p.meliListing?.lastSyncAt?.toISOString(),
      meliExport: p.meliExport,
      stock: p.stock,
      live,
      syncState,
      resyncReasons,
      meliVisitsTotal:
        visitsFromRefresh ?? p.meliListing?.meliVisitsTotal ?? null,
      meliVisitsCheckedAt:
        visitsFromRefresh !== undefined
          ? checkedAt.toISOString()
          : p.meliListing?.meliVisitsCheckedAt?.toISOString() ?? null,
      meliCategoryId,
      meliCategoryName,
      meliCategoryPath,
      categoryAudit,
    });
  }

  return rows;
}
