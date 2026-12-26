import { MeliListingStatus } from '@prisma/client';
import type { MeliItemDetail } from './client';

export type MeliSyncFilter =
  | 'all'
  | 'synced'
  | 'pending'
  | 'issues'
  | 'out_of_sync'
  | 'category_issue';

export type MeliListingHealth = 'ok' | 'warning' | 'error' | 'unknown';

export type ParsedMeliLiveStatus = {
  liveStatus: string;
  subStatuses: string[];
  tags: string[];
  dbStatus: MeliListingStatus;
  health: MeliListingHealth;
  isPaused: boolean;
  isActive: boolean;
  pauseReason: string | null;
  statusLabel: string;
  statusDetail: string | null;
  permalink: string | null;
  availableQuantity: number | null;
  livePrice: number | null;
};

const SUB_STATUS_LABELS: Record<string, string> = {
  out_of_stock: 'Se agotó en Mercado Libre',
  paused_by_seller: 'La pausaste en Mercado Libre',
  picture_download_pending: 'Mercado Libre está cargando las fotos',
  picture_downloading_pending: 'Mercado Libre está cargando las fotos',
  moderation_penalty: 'Mercado Libre la limitó',
  warning: 'Sigue a la venta, pero Mercado Libre la oculta en dos días si no se corrige',
  waiting_for_patch: 'Oculta hasta que se corrija',
  held: 'Mercado Libre la está revisando',
  pending_documentation: 'Mercado Libre pide documentos del repuesto',
  forbidden: 'Mercado Libre la cerró para siempre',
  suspended: 'Mercado Libre la suspendió',
};

export function mapApiStatusToDb(status: string): MeliListingStatus {
  switch (status.toLowerCase()) {
    case 'active':
      return MeliListingStatus.ACTIVE;
    case 'paused':
      return MeliListingStatus.PAUSED;
    case 'closed':
      return MeliListingStatus.CLOSED;
    case 'under_review':
      return MeliListingStatus.UNDER_REVIEW;
    default:
      return MeliListingStatus.ERROR;
  }
}

export function describeSubStatuses(subStatuses: string[], tags: string[]): string | null {
  const parts: string[] = [];

  for (const sub of subStatuses) {
    const label = SUB_STATUS_LABELS[sub];
    parts.push(label ?? sub.replaceAll('_', ' '));
  }

  if (tags.includes('moderation_penalty')) {
    parts.push('Mercado Libre la limitó');
  }

  return parts.length > 0 ? [...new Set(parts)].join('. ') : null;
}

export function parseMeliLiveStatus(item: MeliItemDetail | null): ParsedMeliLiveStatus | null {
  if (!item) return null;

  const liveStatus = item.status.toLowerCase();
  const subStatuses = item.sub_status ?? [];
  const tags = item.tags ?? [];
  const dbStatus = mapApiStatusToDb(liveStatus);
  const isPaused = liveStatus === 'paused';
  const isActive = liveStatus === 'active';

  let health: MeliListingHealth = 'ok';
  let pauseReason: string | null = null;
  let statusDetail: string | null = null;

  if (liveStatus === 'closed') {
    health = 'error';
    statusDetail = 'Está cerrada en Mercado Libre';
  } else if (liveStatus === 'under_review') {
    health = 'warning';
    statusDetail = describeSubStatuses(subStatuses, []) ?? 'Mercado Libre la está revisando';
  } else if (isPaused) {
    health = 'warning';
    pauseReason = describeSubStatuses(subStatuses, tags) ?? 'Está pausada en Mercado Libre';
    statusDetail = pauseReason;
  } else if (subStatuses.includes('out_of_stock') || item.available_quantity === 0) {
    health = 'warning';
    statusDetail = 'Se agotó en Mercado Libre';
  } else if (tags.includes('moderation_penalty')) {
    health = 'warning';
    statusDetail = 'Mercado Libre la limitó';
  }

  const statusLabel =
    liveStatus === 'active'
      ? 'Activa'
      : liveStatus === 'paused'
        ? 'Pausada'
        : liveStatus === 'closed'
          ? 'Cerrada'
          : liveStatus === 'under_review'
            ? 'En revisión'
            : item.status;

  return {
    liveStatus,
    subStatuses,
    tags,
    dbStatus,
    health,
    isPaused,
    isActive,
    pauseReason,
    statusLabel,
    statusDetail,
    permalink: item.permalink ?? null,
    availableQuantity: item.available_quantity ?? null,
    livePrice: item.price ?? null,
  };
}

export function getSyncState(row: {
  meliExport: boolean;
  meliItemId?: string;
  localStatus?: string;
  live?: ParsedMeliLiveStatus | null;
}): 'synced' | 'pending' | 'issues' | 'out_of_sync' {
  if (!row.meliItemId) {
    return row.meliExport ? 'pending' : 'synced';
  }
  if (row.localStatus === 'ERROR') return 'issues';
  if (row.live) {
    if (row.live.health === 'error' || row.live.health === 'warning') return 'issues';
    if (row.localStatus && row.live.dbStatus !== row.localStatus) return 'issues';
  }
  return 'synced';
}

export function matchesSyncFilter(
  filter: MeliSyncFilter,
  syncState: 'synced' | 'pending' | 'issues' | 'out_of_sync',
): boolean {
  if (filter === 'all') return true;
  if (filter === 'synced') return syncState === 'synced';
  if (filter === 'pending') return syncState === 'pending';
  if (filter === 'out_of_sync') return syncState === 'out_of_sync';
  return syncState === 'issues';
}
