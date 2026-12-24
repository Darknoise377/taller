'use client';

import React, { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  Alert,
  Form,
  message,
  Spin,
  Typography,
  ConfigProvider,
  Divider,
  Tag,
  Tooltip,
  Button,
  Modal,
} from 'antd';
import {
  CheckCircleOutlined,
  CloseCircleOutlined,
  ExclamationCircleOutlined,
  SyncOutlined,
  EditOutlined,
  CloudSyncOutlined,
  ShopOutlined,
} from '@ant-design/icons';
import 'dayjs/locale/es';
import './meli.css';
import esES from 'antd/locale/es_ES';
import type { ColumnsType } from 'antd/es/table';
import { formatCurrency } from '@/utils/formatCurrency';
import { quoteListing, normalizeListingType, priceBasis } from '@/lib/meli/priceModel';
import type { MeliSyncFilter } from '@/lib/meli/listingStatus';

import MeliControl from './components/MeliControl';
import MeliTabBar from './components/MeliTabBar';
import type { MeliTabId } from './components/MeliTabBar';
import MeliProductsTab from './components/MeliProductsTab';
import MeliCombosTab from './components/MeliCombosTab';
import MeliSalesTab from './components/MeliSalesTab';
import MeliNetReportTab from './components/MeliNetReportTab';
import MeliConfigTab from './components/MeliConfigTab';
import { syncedMessage, type SyncFailure } from './components/syncFeedback';

import type {
  MeliStatus,
  MeliConfig,
  ListingRow,
  ListingsSummary,
  MeliOrderRow,
} from './types';

const MeliPlan = React.lazy(() => import('./components/MeliPlan'));
const MeliSheets = React.lazy(() => import('./components/MeliSheets'));
const MeliService = React.lazy(() => import('./components/MeliService'));
const MeliCampaigns = React.lazy(() => import('./components/MeliCampaigns'));
const MeliCorrections = React.lazy(() => import('./components/MeliCorrections'));
const MeliCategoryModal = React.lazy(() => import('./components/MeliCategoryModal'));
const { Text } = Typography;

const CONNECTION_ERRORS: Record<string, string> = {
  access_denied: 'Cancelaste la autorización en Mercado Libre.',
  unauthorized: 'Tu sesión de administrador venció. Vuelve a iniciar sesión y conecta la cuenta.',
  missing_code_verifier: 'La solicitud de conexión venció. Pulsa Conectar otra vez.',
};

function healthIcon(health?: string) {
  if (health === 'ok') return <CheckCircleOutlined className="text-green-600" />;
  if (health === 'warning') return <ExclamationCircleOutlined className="text-amber-500" />;
  if (health === 'error') return <CloseCircleOutlined className="text-red-500" />;
  return <ExclamationCircleOutlined className="text-slate-400" />;
}

export default function AdminMeliPage() {
  const [status, setStatus] = useState<MeliStatus | null>(null);
  const [config, setConfig] = useState<MeliConfig | null>(null);
  const [listings, setListings] = useState<ListingRow[]>([]);
  const [summary, setSummary] = useState<ListingsSummary | null>(null);
  const [syncFilter, setSyncFilter] = useState<MeliSyncFilter>('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<MeliOrderRow[]>([]);
  const [orderDateRange, setOrderDateRange] = useState<[string, string] | null>(null);
  const [ordersLoading, setOrdersLoading] = useState(true);
  const [startWithCosts,setStartWithCosts] = useState(false);
  const [periodDays, setPeriodDays] = useState(30);
  const [asOf, setAsOf] = useState(() => Date.now());
  const [ordersError, setOrdersError] = useState(false);
  const [configLoading, setConfigLoading] = useState(false);
  const [syncingAll, setSyncingAll] = useState(false);
  const [syncingPending, setSyncingPending] = useState(false);
  const [refreshingStatus, setRefreshingStatus] = useState(false);
  const [syncingRow, setSyncingRow] = useState<string | null>(null);
  const [syncingOrders, setSyncingOrders] = useState(false);
  const [syncingAutoNow, setSyncingAutoNow] = useState(false);
  const [sheetKey, setSheetKey] = useState<string>();
  const [syncErrors, setSyncErrors] = useState<SyncFailure[]>([]);
  const [returnId,setReturnId]=useState<string>();
  const [activeTab, setActiveTab] = useState<MeliTabId>('products');
  // Corregir stays mounted once opened: its reading and a batch in progress survive a change of tab.
  const [fixesOpened, keepFixes] = useState(false);
  useEffect(() => { if (activeTab === 'fixes') keepFixes(true); }, [activeTab]);
  const [editProductModalOpen, setEditProductModalOpen] = useState(false);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [editProductId, setEditProductId] = useState<string | null>(null);
  const afterEdit = useRef<(() => unknown) | undefined>(undefined);

  const [sectionOf, setSectionOf] = useState<ListingRow | null>(null);

  const [form] = Form.useForm<Omit<MeliConfig, 'id' | 'categoryMap'>>();

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/meli/status');
      if (res.ok) setStatus(await res.json());
    } catch { /* ignore */ }
  }, []);

  const loadConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/meli/config');
      if (res.ok) {
        const cfg: MeliConfig = await res.json();
        setConfig(cfg);
        form.setFieldsValue({
          extraMarginPercent: cfg.extraMarginPercent,
          fixedCostCOP: cfg.fixedCostCOP,
          fixedCostMode: cfg.fixedCostMode ?? 'unconfirmed',
          logisticType: cfg.logisticType,
          defaultListingType: normalizeListingType(cfg.defaultListingType),
          meliShippingCostCOP: cfg.meliShippingCostCOP,
          freeShippingThresholdCOP: cfg.freeShippingThresholdCOP,
          freeInstallments: cfg.freeInstallments ?? 3,
        });
      }
    } catch { /* ignore */ }
  }, [form]);

  const loadListings = useCallback(async (refreshLive = false) => {
    try {
      const qs = refreshLive ? '?refresh=1' : '';
      const res = await fetch(`/api/meli/listings${qs}`);
      if (!res.ok) {
        const err = await res.json();
        message.error(err.error ?? 'No se pudo cargar el catálogo MeLi');
        return false;
      }
      const data: { items: ListingRow[]; summary: ListingsSummary } = await res.json();
      setListings(data.items ?? []);
      setSummary(data.summary ?? null);
      return true;
    } catch {
      message.error('Error de red al cargar publicaciones');
      return false;
    }
  }, []);

  const loadOrders = useCallback(async () => {
    setOrdersLoading(true);
    setOrdersError(false);
    try {
      const res = await fetch('/api/admin/meli/orders');
      if (!res.ok) throw new Error('No se pudieron cargar las órdenes');
      const data = await res.json();
      setAsOf(Date.now());
      setOrders(data.orders || []);
    } catch {
      setOrdersError(true);
    } finally {
      setOrdersLoading(false);
    }
  }, []);

  const handleSyncOrdersFromMeli = useCallback(async () => {
    if (!status?.connected) {
      message.warning('Conecta MeLi primero');
      return;
    }
    setSyncingOrders(true);
    try {
      const res = await fetch('/api/admin/meli/orders', { method: 'POST' });
      const body = await res.json();
      if (res.ok) {
        message.success(`Órdenes encoladas: ${body.synced} · Tareas procesadas: ${body.completed}`);
        if (body.errors) message.warning(`${body.errors} tareas pendientes de revisión`);
        await loadOrders();
      } else {
        message.error(body.error ?? 'Error al importar órdenes');
      }
    } catch {
      message.error('Error de red al importar órdenes');
    } finally {
      setSyncingOrders(false);
    }
  }, [status, loadOrders]);

  const handleTriggerAutoSync = async () => {
    setSyncingAutoNow(true);
    message.loading({ content: 'Sincronizando pedidos e inventario…', key: 'auto-sync' });
    try {
      const res = await fetch('/api/cron/meli-sync', { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        message.open({
          type: data.ok ? 'success' : 'warning',
          content: `Inventario actualizado: ${data.syncedProducts} productos y ${data.syncedCombos} combos. ${data.queued} órdenes en cola. ${data.errors.length} incidencias.`,
          key: 'auto-sync',
        });
        await Promise.all([loadListings(false), loadOrders(), loadConfig()]);
      } else {
        message.error({
          content: data.message || 'Error en la sincronización automática',
          key: 'auto-sync',
        });
      }
    } catch {
      message.error({
        content: 'Error de red al ejecutar auto-sync',
        key: 'auto-sync',
      });
    } finally {
      setSyncingAutoNow(false);
    }
  };

  const handleConnect = () => {
    window.location.href = '/api/meli/auth';
  };

  const handleDisconnect = async () => {
    const res = await fetch('/api/meli/status', { method: 'DELETE' });
    if (res.ok) {
      message.success('Cuenta MeLi desconectada');
      setStatus({ connected: false });
    } else {
      message.error('Error al desconectar');
    }
  };

  const handleSaveConfig = async () => {
    try {
      const values = await form.validateFields();
      setConfigLoading(true);
      const res = await fetch('/api/meli/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });
      if (res.ok) {
        const updated: MeliConfig = await res.json();
        setConfig(updated);
        message.success('Configuración guardada');
        await loadListings(false);
      } else {
        const err = await res.json();
        message.error(err.error ?? 'Error al guardar');
      }
    } catch (error) {
      if (error instanceof Error) message.error('No se pudo guardar la configuración');
    } finally {
      setConfigLoading(false);
    }
  };

  const handleRefreshLiveStatus = async () => {
    if (!status?.connected) {
      message.warning('Conecta MeLi primero');
      return;
    }
    setRefreshingStatus(true);
    try {
      if (await loadListings(true)) message.success('Estados actualizados desde Mercado Libre');
    } finally {
      setRefreshingStatus(false);
    }
  };

  const openSheet = useCallback((key: string) => {
    setSheetKey(key);
    setActiveTab('sheets');
  }, []);
  /** `saved` se ejecuta si se guarda el producto. */
  const editProduct = useCallback((productId: string, saved?: () => unknown) => {
    afterEdit.current = saved;
    setIframeLoaded(false);
    setEditProductId(productId);
    setEditProductModalOpen(true);
  }, []);

  const handleSyncProduct = useCallback(
    async (productId: string) => {
      setSyncingRow(productId);
      try {
        const res = await fetch(`/api/meli/sync/${productId}`, { method: 'POST' });
        const body = await res.json();
        if (res.ok) {
          message.open(syncedMessage(body));
          setSyncErrors((list) => list.filter((e) => e.productId !== productId));
          await loadListings(status?.connected ?? false);
        } else {
          message.error(body.error ?? 'Error al sincronizar', 8);
        }
      } catch {
        message.error('No se pudo sincronizar el producto');
      } finally {
        setSyncingRow(null);
      }
    },
    [loadListings, status],
  );

  const runBulkSync = async (onlyPending: boolean) => {
    if (onlyPending) setSyncingPending(true);
    else setSyncingAll(true);
    try {
      const res = await fetch('/api/meli/sync/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ onlyPending }),
      });
      const body: { synced: number; errors: SyncFailure[] } = await res.json();
      if (res.ok) {
        message.open({
          type: body.errors.length ? 'warning' : 'success',
          content: `Sincronizados: ${body.synced} producto(s)${body.errors.length ? `. ${body.errors.length} por revisar en la lista` : ''}`,
        });
        setSyncErrors(body.errors);
        await loadListings(status?.connected ?? false);
      } else {
        message.error('Error en la sincronización masiva');
      }
    } catch {
      message.error('No se pudo completar la sincronización');
    } finally {
      setSyncingAll(false);
      setSyncingPending(false);
    }
  };

  const filteredListings = useMemo(() => {
    let filtered = listings;
    if (syncFilter === 'synced') {
      filtered = filtered.filter((row) => Boolean(row.meliItemId) && row.syncState === 'synced');
    } else if (syncFilter === 'category_issue') {
      filtered = filtered.filter((row) => Boolean(row.categoryAudit?.needsCorrection));
    } else if (syncFilter !== 'all') {
      filtered = filtered.filter((row) => row.syncState === syncFilter);
    }

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      filtered = filtered.filter(
        (row) =>
          row.productName.toLowerCase().includes(term) ||
          row?.meliItemId?.toLowerCase().includes(term) ||
          row?.meliCategoryName?.toLowerCase().includes(term) ||
          row?.productCategory?.toLowerCase().includes(term),
      );
    }
    return filtered;
  }, [listings, syncFilter, searchTerm]);

  const outOfSyncCount =
    summary?.outOfSync ?? listings.filter((r) => r.syncState === 'out_of_sync').length;

  const columns: ColumnsType<ListingRow> = useMemo(
    () => [
      {
        title: 'Producto',
        dataIndex: 'productName',
        key: 'productName',
        width: 230,
        ellipsis: true,
        render: (name: string, row) => (
          <Tooltip title={name} placement="topLeft">
            <div className="flex flex-col">
              <button className="meli-product-link" type="button" onClick={event => {
                event.stopPropagation();
                editProduct(row.productId);
              }}>{name}</button>
              <div
                className="text-xs text-slate-500 mt-0.5"
                style={{
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: '210px',
                }}
              >
                Stock: {row.stock}
                {row.priceProtected && <Tooltip title="Precio protegido desde Plan"><span> · Protegido</span></Tooltip>}
                {(row.meliExport || row.meliItemId) && <button className="mg-link" type="button"
                  onClick={e=>{e.stopPropagation();openSheet('product:'+row.productId);}}>
                  Ver ficha
                </button>}
                {row.meliItemId && (
                  <>
                    {' · '}
                    <a
                      href={
                        row.live?.permalink ??
                        `https://articulo.mercadolibre.com.co/${row.meliItemId?.replace(/^([A-Z]{3})(\d+)/, '$1-$2')}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        display: 'inline-block',
                        maxWidth: '130px',
                      }}
                    >
                      Ver en MeLi
                    </a>
                  </>
                )}
              </div>
            </div>
          </Tooltip>
        ),
      },
      {
        title: 'Categoría MeLi',
        key: 'meliCategory',
        width: 200,
        render: (_: unknown, row) => {
          if (!row.meliItemId && !row.meliExport) return '—';
          const audit = row.categoryAudit;
          const colors = { mismatch: 'red', warning: 'gold', correct: 'green', unassigned: 'default' };
          return <button type="button" className="meli-category-link"
            title={row.meliCategoryPath ?? 'Revisar categoría'} onClick={event => {
              event.stopPropagation();
              if (row.meliItemId) setSectionOf(row);
              else setActiveTab('fixes');
            }}>
            <span>{row.meliCategoryName || 'Ver categoría'}</span>
            {audit && <Tag color={colors[audit.status]}>{audit.label}</Tag>}
          </button>;
        },
      },
      {
        title: 'Precio base',
        dataIndex: 'basePrice',
        key: 'basePrice',
        render: (v: number) => formatCurrency(v),
        align: 'right',
        width: 100,
      },
      {
        title: 'Precio MeLi',
        dataIndex: 'meliPrice',
        key: 'meliPrice',
        render: (v: number, row) => {
          if (row.live?.livePrice != null) {
            return (
              <Tooltip title="Precio en vivo en MeLi">
                <Text strong>{formatCurrency(row.live.livePrice)}</Text>
              </Tooltip>
            );
          }
          if (!row.meliItemId || !v) {
            if (config?.fixedCostMode === 'unconfirmed') return <Tag>Revisar fijo</Tag>;
            if (config) {
              const preview = quoteListing(priceBasis(row.basePrice, row.cost), config, row.listingType);
              return (
                <Tooltip title="Precio estimado (no publicado)">
                  <Text type="secondary">{formatCurrency(preview.meliPrice)}</Text>
                </Tooltip>
              );
            }
            return '—';
          }
          return <Text strong>{formatCurrency(v)}</Text>;
        },
        align: 'right',
        width: 110,
      },
      {
        title: 'Contribución est.',
        key: 'profit',
        align: 'right',
        width: 125,
        render: (_: unknown, row) => {
          if (!config) return <Text type="secondary">—</Text>;
          if (row.cost == null || row.cost <= 0) return <Tag>Falta costo</Tag>;
          if (config.fixedCostMode === 'unconfirmed') return <Tag>Revisar fijo</Tag>;
          const quote = quoteListing(priceBasis(row.basePrice, row.cost), config, row.listingType);
          const price = row.live?.livePrice ?? (row.meliItemId && row.meliPrice > 0 ? row.meliPrice : quote.meliPrice);
          const exact = row.quote?.meliPrice === price ? row.quote : null;
          const commission = exact?.fee ?? Math.round(price * quote.meliCommissionRate / 100);
          const shipping = exact?.shipping ?? (price >= (config.freeShippingThresholdCOP ?? 60000)
            ? Math.max(config.meliShippingCostCOP ?? 10000, config.fixedCostMode === 'shipping' ? config.fixedCostCOP : 0) : config.fixedCostMode === 'shipping' ? config.fixedCostCOP : 0);
          const operating = exact?.operating ?? quote.fixedCostCOP;
          const net = price - commission - operating - shipping;
          const profit = net - row.cost;
          return (
            <Tooltip
              title={
                <div className="text-xs min-w-[150px]">
                  <div className="flex justify-between"><span>Venta:</span> <span>{formatCurrency(price)}</span></div>
                  <div className="flex justify-between text-red-300"><span>Comisión {exact ? "cotizada" : "estimada"}:</span> <span>-{formatCurrency(commission)}</span></div>
                  <div className="flex justify-between text-red-300"><span>Costo fijo:</span> <span>-{formatCurrency(operating)}</span></div>
                  <div className="flex justify-between"><span>Flete estimado</span><span>-{formatCurrency(shipping)}</span></div>
                  <Divider style={{ margin: '4px 0', borderColor: '#475569' }} />
                  <div className="flex justify-between text-blue-300"><span>Neto operativo:</span> <span>{formatCurrency(net)}</span></div>
                  <div className="flex justify-between text-slate-300"><span>Costo de compra:</span> <span>-{formatCurrency(row.cost)}</span></div>
                  <Divider style={{ margin: '4px 0', borderColor: '#475569' }} />
                  <div className="flex justify-between text-green-300 font-bold"><span>Diferencia:</span> <span>{formatCurrency(profit)}</span></div>
                </div>
              }
            >
              <Tag className={profit >= 0 ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-700 border-red-200'} style={{ margin: 0 }}>
                {formatCurrency(profit)}
              </Tag>
            </Tooltip>
          );
        }
      },
      {
        title: 'Sincronización',
        key: 'syncState',
        width: 110,
        render: (_: unknown, row) => {
          if (!row.meliExport && !row.meliItemId) {
            return <Tag>No exportado</Tag>;
          }
          if (row.syncState === 'pending') {
            return <Tag color="orange">Pendiente</Tag>;
          }
          if (row.syncState === 'out_of_sync') {
            return (
              <Tooltip title={row.resyncReasons.join(' · ')}>
                <Tag color="volcano">Re-sync</Tag>
              </Tooltip>
            );
          }
          if (row.syncState === 'issues') {
            return <Tag color="red">Revisar</Tag>;
          }
          return <Tag color="green">Sincronizado</Tag>;
        },
      },
      {
        title: 'Visitas (30d)',
        key: 'visits',
        width: 95,
        align: 'center',
        render: (_: unknown, row) => {
          if (!row.meliItemId) return <Text type="secondary">—</Text>;
          if (row.meliVisitsTotal == null) {
            return (
              <Tooltip title="Pulsa «Actualizar estados» para cargar visitas desde MeLi">
                <Text type="secondary" className="text-xs">
                  Sin datos
                </Text>
              </Tooltip>
            );
          }
          return (
            <Tooltip
              title={
                row.meliVisitsCheckedAt
                  ? `Consultado: ${new Date(row.meliVisitsCheckedAt).toLocaleString('es-CO')}`
                  : 'Últimos 30 días'
              }
            >
              <Text strong>{row.meliVisitsTotal.toLocaleString('es-CO')}</Text>
            </Tooltip>
          );
        },
      },
      {
        title: 'Estado en MeLi',
        key: 'liveStatus',
        width: 165,
        render: (_: unknown, row) => {
          if (!row.meliItemId) {
            return row.meliExport ? (
              <Tag color="orange">Por publicar</Tag>
            ) : (
              <Tag>—</Tag>
            );
          }

          if (!row.live) {
            const colorMap: Record<string, string> = {
              ACTIVE: 'green',
              PAUSED: 'gold',
              CLOSED: 'default',
              UNDER_REVIEW: 'blue',
              ERROR: 'red',
            };
            return (
              <Tooltip title="Pulsa «Actualizar estados» para consultar MeLi en vivo">
                <Tag color={colorMap[row.localStatus ?? ''] ?? 'default'}>
                  {row.localStatus ?? 'Local'} (sin consultar)
                </Tag>
              </Tooltip>
            );
          }

          const tagColor =
            row.live.health === 'ok'
              ? 'green'
              : row.live.health === 'warning'
                ? 'gold'
                : row.live.health === 'error'
                  ? 'red'
                  : 'default';

          const detail = row.live.pauseReason ?? row.live.statusDetail;

          return (
            <div className="flex items-start gap-1.5">
              {healthIcon(row.live.health)}
              <div>
                <Tag color={tagColor}>{row.live.statusLabel}</Tag>
                {row.resyncReasons.length > 0 && (
                  <div className="text-xs text-volcano mt-1 max-w-[200px] leading-snug">
                    {row.resyncReasons[0]}
                  </div>
                )}
                {detail && (
                  <div className="text-xs text-slate-500 mt-1 max-w-[190px] leading-snug">
                    {detail}
                  </div>
                )}
              </div>
            </div>
          );
        },
      },
      {
        title: 'Acciones',
        key: 'actions',
        fixed: 'right',
        width: 105,
        render: (_: unknown, row) => (
          <Button
            size="small"
            icon={<SyncOutlined spin={syncingRow === row.productId} />}
            onClick={(e) => {
              e.stopPropagation();
              handleSyncProduct(row.productId);
            }}
            disabled={!status?.connected || !!syncingRow || syncingAll || syncingPending}
          >
            {row.meliItemId ? 'Actualizar' : 'Publicar'}
          </Button>
        ),
      },
    ],
    [config, syncingRow, syncingAll, syncingPending, handleSyncProduct, openSheet, editProduct, status?.connected],
  );

  // MeLi sends the browser back with the result of the connection in the address.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const error = params.get('error');
    if (!error && !params.has('connected')) return;
    if (error) message.error(CONNECTION_ERRORS[error] ?? 'No se completó la conexión con Mercado Libre. Vuelve a intentarlo desde Ajustes.', 8);
    else message.success('Cuenta de Mercado Libre conectada.');
    window.history.replaceState(null, '', window.location.pathname);
  }, []);

  useEffect(() => {
    setLoading(true);
    Promise.all([loadStatus(), loadConfig(), loadListings(false)]).finally(() => setLoading(false));
    const statusInterval = setInterval(loadStatus, 60_000);

    const handleMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin) return;
      if (e.data?.type === 'PRODUCT_SAVED') {
        setEditProductModalOpen(false);
        setEditProductId(null);
        loadListings(false);
        afterEdit.current?.();
      } else if (e.data?.type === 'PRODUCT_CANCELLED') {
        setEditProductModalOpen(false);
        setEditProductId(null);
      }
    };
    window.addEventListener('message', handleMessage);

    return () => {
      clearInterval(statusInterval);
      window.removeEventListener('message', handleMessage);
    };
  }, [loadStatus, loadConfig, loadListings]);

  const ordersVisible = activeTab === 'plan' || activeTab === 'sales' || activeTab === 'net' || activeTab === 'control';
  useEffect(() => {
    if (ordersVisible) void loadOrders();
  }, [ordersVisible, loadOrders]);

  const lastAutoSync = config?.lastRun;
  const lastAutoSyncTime = lastAutoSync?.timestamp
    ? new Date(lastAutoSync.timestamp).toLocaleString('es-CO', {
        timeZone: 'America/Bogota',
        hour: '2-digit',
        minute: '2-digit',
        day: 'numeric',
        month: 'short',
      })
    : null;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Spin size="large">
          <div className="mt-3 text-gray-500 text-sm">
            Cargando integración MeLi...
          </div>
        </Spin>
      </div>
    );
  }

  return (
    <ConfigProvider locale={esES} theme={{ token: { colorPrimary: '#17578a', borderRadius: 9, controlHeight: 38 } }}>
      <div className="meli-workspace">
        <header className="meli-header">
          <div className="meli-brand">
            <span className="meli-brand-icon" aria-hidden><ShopOutlined /></span>
            <div><h1>Mercado Libre</h1><p>Colombia <span aria-hidden>·</span> Canal de ventas</p></div>
          </div>
          <div className="meli-connection">
            <span className="meli-status" data-connected={Boolean(status?.connected)}><i />{status?.connected ? 'Conectado' : 'Sin conexión'}</span>
            {status?.connected && status.nickname && <span>@{status.nickname}</span>}
          </div>
          <div className="meli-sync">
            <Button type="primary" icon={<CloudSyncOutlined />} loading={syncingAutoNow} disabled={!status?.connected}
              onClick={handleTriggerAutoSync}>Sincronizar canal</Button>
            {lastAutoSyncTime && <small>Última sincronización · {lastAutoSyncTime}{lastAutoSync?.errorsCount ? ` · ${lastAutoSync.errorsCount} incidencias` : ''}</small>}
          </div>
        </header>

        {/* ── Tab Navigation ── */}
        <MeliTabBar
          activeTab={activeTab}
          onChange={tab=>{setReturnId(undefined);setStartWithCosts(false);setActiveTab(tab);}}
          categoryIssuesCount={summary?.categoryIssues || 0}
          outOfSyncCount={outOfSyncCount}
        />

        <section className="meli-panel" id={'meli-panel-' + activeTab} role="tabpanel" aria-labelledby={'meli-tab-' + activeTab}>
        {status?.connected && fixesOpened && <div hidden={activeTab !== 'fixes'}><React.Suspense fallback={<Spin />}>
          <MeliCorrections openSheet={openSheet} editProduct={editProduct} changed={loadListings} reloadSettings={loadConfig} /></React.Suspense></div>}
        {['fixes','sheets','service','campaigns'].includes(activeTab) && (
          !status?.connected ? <Alert type="info" showIcon message="Conecta tu cuenta de Mercado Libre para consultar el canal."
            action={<Button onClick={()=>setActiveTab('config')}>Ir a ajustes</Button>}/> :
          <React.Suspense fallback={<Spin />}>
            {activeTab==='sheets' && <MeliSheets initialKey={sheetKey} onSelect={setSheetKey}/>}
            {activeTab==='service' && <MeliService/>}
            {activeTab==='campaigns' && <MeliCampaigns/>}
          </React.Suspense>
        )}
        {activeTab === 'products' && (
          <MeliProductsTab
            status={status}
            handleRefreshLiveStatus={handleRefreshLiveStatus}
            refreshingStatus={refreshingStatus}
            summary={summary}
            outOfSyncCount={outOfSyncCount}
            filteredListings={filteredListings}
            syncFilter={syncFilter}
            setSyncFilter={setSyncFilter}
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            columns={columns}
            syncingAll={syncingAll}
            syncingPending={syncingPending}
            runBulkSync={runBulkSync}
            syncErrors={syncErrors}
            clearSyncErrors={() => setSyncErrors([])}
            openSheet={openSheet}
            openFixes={() => setActiveTab('fixes')}
            onListingClick={productId => editProduct(productId)}
          />
        )}

        {activeTab === 'combos' && (
          <MeliCombosTab status={status} config={config} openSheet={openSheet} />
        )}

        {ordersVisible && ordersError && <Alert type="error" showIcon message="No se pudieron cargar las órdenes"
          action={<Button onClick={loadOrders}>Reintentar</Button>} />}
        {activeTab==='plan' && !ordersError && (ordersLoading && !orders.length ? <Spin/> :
          <React.Suspense fallback={<Spin/>}>
            <MeliPlan startWithCosts={startWithCosts} listings={listings} orders={orders} config={config} now={asOf} connected={!!status?.connected}
              refresh={async()=>{ await Promise.all([loadOrders(),loadListings(false)]); }}
              openSettings={()=>setActiveTab('config')} openSheet={openSheet}/>
          </React.Suspense>)}
        {activeTab === 'control' && !ordersError && (ordersLoading && !orders.length ? <Spin /> :
          <MeliControl inspect={id=>{setReturnId(id);setActiveTab('sales');}} openCosts={()=>{setStartWithCosts(true);setActiveTab('plan');}} days={periodDays} setDays={setPeriodDays} now={asOf} report={()=>setActiveTab('net')}
            refreshVisits={handleRefreshLiveStatus} refreshing={refreshingStatus} listings={listings} orders={orders} config={config}
            settings={() => setActiveTab('config')}
            refresh={async () => { await Promise.all([loadListings(false), loadOrders()]); }} />)}
        {activeTab === 'sales' && !ordersError && (
          <MeliSalesTab
            initialReturn={returnId}
            refreshStock={async()=>{await Promise.all([loadOrders(),loadListings(false)]);}}
            control={()=>setActiveTab('control')}
            status={status}
            orders={orders}
            config={config}
            ordersLoading={ordersLoading}
            orderDateRange={orderDateRange}
            setOrderDateRange={setOrderDateRange}
            syncingOrders={syncingOrders}
            handleSyncOrdersFromMeli={handleSyncOrdersFromMeli}
          />
        )}

        {activeTab === 'net' && !ordersError && (
          <MeliNetReportTab days={periodDays} setDays={setPeriodDays} now={asOf} listings={listings}
            status={status}
            orders={orders}
            config={config}
            loading={ordersLoading}
          />
        )}

        {activeTab === 'config' && !config && <Alert type="warning" message="Configuración no disponible"
          action={<Button onClick={loadConfig}>Reintentar</Button>} />}
        {activeTab === 'config' && config && (
          <MeliConfigTab
            status={status}
            config={config}
            form={form}
            configLoading={configLoading}
            handleConnect={handleConnect}
            handleDisconnect={handleDisconnect}
            handleSaveConfig={handleSaveConfig}
            loadStatus={loadStatus}
          />
        )}

        </section>
      </div>

      {/* Product Edit Iframe Modal */}
      <Modal
        title={
          <div className="flex items-center gap-3 py-1">
            <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center">
              <EditOutlined className="text-blue-600 text-lg" />
            </div>
            <div>
              <div className="text-lg font-bold text-slate-800">Editar Producto</div>
              <div className="text-xs text-slate-500 font-normal">Actualiza el inventario, precio y detalles técnicos</div>
            </div>
          </div>
        }
        open={editProductModalOpen}
        onCancel={() => {
          setEditProductModalOpen(false);
          setEditProductId(null);
          setIframeLoaded(false);
        }}
        footer={null}
        className="meli-modal"
        width="min(950px, 95vw)"
        styles={{
          body: { padding: 0, height: '78vh', position: 'relative', background: '#f8fafc' },
          header: { padding: '16px 24px', borderBottom: '1px solid #e2e8f0', margin: 0 },
        }}
        closeIcon={<CloseCircleOutlined className="text-xl text-slate-400 hover:text-red-500 transition-colors" />}
        destroyOnClose
      >
        {!iframeLoaded && (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-slate-50/80 backdrop-blur-sm z-10">
            <Spin size="large" />
            <div className="mt-4 text-slate-500 font-medium">Cargando editor de producto...</div>
          </div>
        )}
        {editProductId && (
          <iframe
            src={`/admin/products?edit=${editProductId}&iframe=true`}
            style={{
              width: '100%',
              height: '100%',
              border: 'none',
              opacity: iframeLoaded ? 1 : 0,
              transition: 'opacity 0.4s ease-in-out',
            }}
            title={`Editar ${editProductId}`}
            onLoad={() => setIframeLoaded(true)}
          />
        )}
      </Modal>

      {sectionOf && <React.Suspense fallback={null}>
        <MeliCategoryModal listing={sectionOf} close={() => setSectionOf(null)} changed={loadListings} /></React.Suspense>}
    </ConfigProvider>
  );
}
