'use client';

import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import Sheet from '@/components/Sheet';
import { sentence, sentences } from '@/lib/panel/period';
import { areaOf, lastSyncWords, LISTING_VIEWS, partFrom, sentWords, syncWords, type MeliDraft, type MeliPart, type SentAnswer } from '@/lib/panel/meli';
import { Card, Failure, LINK, PageHeader, PRIMARY, Skeleton } from '../ui/kit';
import { useAddress } from '../ui/useAddress';
import { askPanel, usePanelData } from '../ui/usePanelData';
import ListingView from './components/ListingView';
import MeliListings, { type SentReport } from './components/MeliListings';
import MeliNav from './components/MeliNav';
import type { ListingRow, ListingsSummary, MeliConfig, MeliOrderRow, MeliStatus } from './types';
import './meli.css';

// Each part arrives when it is opened.
const PartSheet = lazy(() => import('../products/PartSheet'));
const MeliCorrections = lazy(() => import('./components/MeliCorrections'));
const MeliCombos = lazy(() => import('./components/MeliCombos'));
const MeliSheets = lazy(() => import('./components/MeliSheets'));
const MeliSalesTab = lazy(() => import('./components/MeliSalesTab'));
const MeliDispatch = lazy(() => import('./components/MeliDispatch'));
const MeliReturns = lazy(() => import('./components/MeliReturns'));
const MeliService = lazy(() => import('./components/MeliService'));
const MeliControl = lazy(() => import('./components/MeliControl'));
const MeliPlan = lazy(() => import('./components/MeliPlan'));
const MeliNetReportTab = lazy(() => import('./components/MeliNetReportTab'));
const MeliCampaigns = lazy(() => import('./components/MeliCampaigns'));
const SectionForm = lazy(() => import('./components/SectionForm'));
const MeliSettings = lazy(() => import('./components/MeliSettings'));
const SaleSheet = lazy(() => import('./components/SaleSheet'));

const CONNECTION_ERRORS: Record<string, string> = {
  access_denied: 'Cancelaste la autorización en Mercado Libre.',
  unauthorized: 'Tu sesión del panel venció. Vuelve a entrar y conecta la cuenta.',
  missing_code_verifier: 'La solicitud de conexión venció. Vuelve a pulsar Conectar.',
  not_configured: 'Falta guardar en Vercel los datos de la aplicación de Mercado Libre.',
};
/** Without the account, these have nothing to show. */
const NEED_ACCOUNT: MeliPart[] = ['corregir', 'fichas', 'despachos', 'atencion', 'campanas'];
const NEED_ORDERS: MeliPart[] = ['ventas', 'control', 'plan', 'reporte'];

interface Listings { items: ListingRow[]; summary: ListingsSummary }
interface SyncAnswer { ok: boolean; syncedProducts?: number; syncedCombos?: number; errors?: string[]; message?: string }

const Waiting = () => <div role="status" aria-label="Cargando Mercado Libre" className="grid gap-4"><Skeleton className="h-24" /><Skeleton className="h-96" /></div>;
const Part = ({ children }: { children: ReactNode }) => <Suspense fallback={<Waiting />}>{children}</Suspense>;
/** The parts made with the tables of Ant Design. */
const Tables = ({ children }: { children: ReactNode }) => <div className="meli-workspace meli-panel"><Part>{children}</Part></div>;

function Screen() {
  const { params, show, open, close } = useAddress(), part = partFrom(params.get('ver'));
  const status = usePanelData<MeliStatus>('/api/meli/status'), settings = usePanelData<MeliConfig>('/api/meli/config'), listings = usePanelData<Listings>('/api/meli/listings');
  const { change: keepListings } = listings, { change: keepStatus, reload: readStatus } = status, { change: keepSettings, reload: readSettings } = settings;
  const connected = !!status.data?.connected, config = settings.data, rows = listings.data?.items;

  const [orders, setOrders] = useState<{ list: MeliOrderRow[]; at: number; loading: boolean; error?: string }>({ list: [], at: Date.now(), loading: true });
  const [dates, setDates] = useState<[string, string] | null>(null), [days, setDays] = useState(30), [search, setSearch] = useState('');
  const [working, work] = useState<'sync' | 'refresh' | 'orders'>(), [sending, send] = useState<{ done: number; total: number }>(), [report, tell] = useState<SentReport>();
  const [edited, edit] = useState<{ id: string; saved?: () => unknown }>(), [moving, move] = useState(false);
  // «Corregir» stays once opened: its reading and what it is sending survive a change of part.
  const [fixing, keepFixing] = useState(part === 'corregir'), stopped = useRef(false);
  useEffect(() => { if (part === 'corregir') keepFixing(true); }, [part]);
  useEffect(() => { stopped.current = false; return () => { stopped.current = true; }; }, []);

  const go = useCallback((next: MeliPart, more: Record<string, string | null> = {}) => {
    show({ ver: next, estado: null, ficha: null, orden: null, costos: null, publicacion: null, ...more });
    window.scrollTo({ top: 0 });
  }, [show]);
  const openFicha = useCallback((key: string) => go('fichas', { ficha: key }), [go]);
  const editPart = useCallback((id: string, saved?: () => unknown) => edit({ id, saved }), []);

  const readListings = useCallback(async (live = false) => {
    try { const answer = await askPanel<Listings>(`/api/meli/listings${live ? '?refresh=1' : ''}`); keepListings(() => answer); return true; }
    catch (error) { toast.error((error as Error).message); return false; }
  }, [keepListings]);
  const readOrders = useCallback(async () => {
    setOrders((before) => ({ ...before, loading: true, error: undefined }));
    try { const { orders: list } = await askPanel<{ orders: MeliOrderRow[] }>('/api/admin/meli/orders'); setOrders({ list: list ?? [], at: Date.now(), loading: false }); }
    catch (error) { setOrders((before) => ({ ...before, loading: false, error: (error as Error).message })); }
  }, []);
  const readBoth = useCallback(async () => { await Promise.all([readOrders(), readListings()]); }, [readOrders, readListings]);
  const needsOrders = NEED_ORDERS.includes(part);
  useEffect(() => { if (needsOrders) void readOrders(); }, [needsOrders, readOrders]);

  // Mercado Libre sends the browser back with what came of the connection in the address.
  useEffect(() => {
    const back = new URLSearchParams(window.location.search), error = back.get('error');
    if (!error && !back.has('connected')) return;
    if (error) toast.error(CONNECTION_ERRORS[error] ?? 'No se completó la conexión con Mercado Libre. Vuelve a intentarlo.', { duration: 8000 });
    else toast.success('Tu cuenta de Mercado Libre quedó conectada.');
    close('error');
    close('connected');
  }, [close]);

  const during = async (what: NonNullable<typeof working>, task: () => Promise<unknown>) => {
    work(what);
    try { await task(); } catch (error) { toast.error((error as Error).message); } finally { work(undefined); }
  };
  const syncAll = () => during('sync', async () => {
    const answer = await askPanel<SyncAnswer>('/api/cron/meli-sync', { method: 'POST' });
    if (answer.ok) toast.success(syncWords(answer));
    else toast.warning('No todo se pudo sincronizar.', { description: sentences(answer.errors?.slice(0, 3) ?? []), duration: 10_000 });
    readSettings();
    await readBoth();
  });
  const refresh = () => during('refresh', async () => { if (await readListings(true)) toast.success('Estados y visitas al día.'); });
  const bringOrders = () => during('orders', async () => {
    const answer = await askPanel<{ synced: number; errors: number }>('/api/admin/meli/orders', { method: 'POST' });
    toast.success(answer.synced ? `Trajimos ${answer.synced} ${answer.synced === 1 ? 'venta' : 'ventas'} de Mercado Libre.` : 'No hay ventas nuevas.');
    if (answer.errors) toast.warning(answer.errors === 1 ? 'Una venta quedó por revisar en Control.' : `${answer.errors} ventas quedaron por revisar en Control.`);
    await readOrders();
  });
  const sendOne = async (id: string) => {
    const answer = await askPanel<SentAnswer>(`/api/meli/sync/${id}`, { method: 'POST' });
    await readListings();
    return sentWords(answer);
  };
  const sendAll = async (list: ListingRow[]) => {
    const failures: SentReport['failures'] = [];
    tell(undefined);
    for (const [done, { productId, productName }] of list.entries()) {
      if (stopped.current) return;
      send({ done, total: list.length });
      try { await askPanel(`/api/meli/sync/${productId}`, { method: 'POST' }); } catch (error) { failures.push({ productId, name: productName, error: (error as Error).message }); }
    }
    send(undefined);
    tell({ sent: list.length - failures.length, failures });
    await readListings();
  };
  const saveSettings = async (draft: MeliDraft) => {
    const saved = await askPanel<MeliConfig>('/api/meli/config', { method: 'PUT', body: JSON.stringify(draft) });
    keepSettings(() => saved);
    void readListings();
  };
  const disconnect = async () => { await askPanel('/api/meli/status', { method: 'DELETE' }); keepStatus(() => ({ connected: false })); };

  const failure = status.error ?? settings.error ?? listings.error;
  const again = () => { readStatus(); readSettings(); listings.reload(); };
  const shown = rows?.find(({ productId }) => productId === params.get('publicacion')), order = params.get('venta');
  const counts = { productos: listings.data?.summary.outOfSync, corregir: listings.data?.summary.categoryIssues };
  const ordersReady = orders.list.length > 0 || !orders.loading, openOrder = (id: string) => open('venta', id);

  return (
    <>
      <PageHeader title="Mercado Libre" text={status.data && config && (connected ? `${status.data.nickname ? `@${status.data.nickname}. ` : ''}${sentence(lastSyncWords(config.lastRun, Date.now()))}` : 'Tu cuenta no está conectada.')}>
        {connected && <button type="button" disabled={!!working} onClick={syncAll} className={PRIMARY}><RefreshCw aria-hidden="true" className={`size-4 ${working === 'sync' ? 'animate-spin motion-reduce:animate-none' : ''}`} />{working === 'sync' ? 'Sincronizando' : 'Sincronizar ahora'}</button>}
      </PageHeader>
      <MeliNav part={part} counts={counts} onGo={go} />
      {failure && <div className="mb-4"><Failure message={failure} onRetry={again} /></div>}
      {!status.data || !config || !rows ? !failure && <Waiting /> : (
        <div role="tabpanel" id={`parte-${areaOf(part).id}`} aria-labelledby={`ver-${areaOf(part).id}`}>
          {!connected && part !== 'ajustes' && (
            <Card title="Conecta tu cuenta de Mercado Libre" text="Así la tienda publica, recibe tus ventas y mantiene las unidades iguales en los dos lados." className="mb-4">
              <a href="/api/meli/auth" className={PRIMARY}>Conectar con Mercado Libre</a>
            </Card>
          )}
          {connected && fixing && <div hidden={part !== 'corregir'}><Tables><MeliCorrections openSheet={openFicha} editProduct={editPart} changed={readListings} reloadSettings={readSettings} /></Tables></div>}
          {part === 'productos' && <MeliListings listings={rows} config={config} connected={connected} view={LISTING_VIEWS.find(({ id }) => id === params.get('estado')) ?? LISTING_VIEWS[0]} search={search} refreshing={working === 'refresh'} sending={sending} report={report}
            onView={(id) => show({ estado: id === 'todos' ? null : id })} onSearch={setSearch} onOpen={(id) => open('publicacion', id)} onRefresh={refresh} onSend={(list) => void sendAll(list)} onCorregir={() => go('corregir')} onSettings={() => go('ajustes')} />}
          {needsOrders && orders.error && <Failure message={orders.error} onRetry={() => void readOrders()} />}
          {needsOrders && !orders.error && !ordersReady && <Waiting />}
          <Part>
            {part === 'combos' && <MeliCombos config={config} connected={connected} onFicha={openFicha} />}
            {part === 'ajustes' && <MeliSettings status={status.data} config={config} onSave={saveSettings} onDisconnect={disconnect} />}
          </Part>
          {connected && (part === 'fichas' || part === 'despachos' || part === 'atencion' || part === 'campanas') && <Tables>
            {part === 'fichas' && <MeliSheets initialKey={params.get('ficha') ?? undefined} onSelect={(key) => show({ ficha: key ?? null })} />}
            {part === 'despachos' && <MeliDispatch open={openOrder} syncing={working === 'orders'} sync={bringOrders} inspect={(id) => go('devoluciones', { orden: id })} control={() => go('control')} />}
            {part === 'atencion' && <MeliService />}
            {part === 'campanas' && <MeliCampaigns />}
          </Tables>}
          {part === 'devoluciones' && <Tables><MeliReturns key={params.get('orden') ?? ''} initial={params.get('orden') ?? undefined} open={openOrder} refreshStock={readBoth} /></Tables>}
          {needsOrders && !orders.error && ordersReady && <Tables>
              {part === 'ventas' && <MeliSalesTab now={orders.at} open={openOrder} connected={connected} orders={orders.list} config={config} ordersLoading={orders.loading} orderDateRange={dates} setOrderDateRange={setDates} syncingOrders={working === 'orders'} handleSyncOrdersFromMeli={bringOrders} />}
              {part === 'control' && <MeliControl inspect={(id) => go('devoluciones', { orden: id })} openCosts={() => go('plan', { costos: '1' })} changes={() => go('productos', { estado: 'cambios' })} days={days} setDays={setDays} now={orders.at} report={() => go('reporte')} refreshVisits={refresh} refreshing={working === 'refresh'} listings={rows} orders={orders.list} config={config} settings={() => go('ajustes')} refresh={readBoth} />}
              {part === 'plan' && <MeliPlan startWithCosts={params.has('costos')} listings={rows} orders={orders.list} config={config} now={orders.at} connected={connected} refresh={readBoth} openSettings={() => go('ajustes')} openSheet={openFicha} />}
              {part === 'reporte' && <MeliNetReportTab days={days} setDays={setDays} now={orders.at} listings={rows} status={status.data} orders={orders.list} config={config} loading={orders.loading} />}
          </Tables>}
          {!connected && NEED_ACCOUNT.includes(part) && <p className="text-sm text-(--soft)">Esta parte se lee directamente de tu cuenta. <button type="button" onClick={() => go('productos')} className={LINK}>Ver los productos</button></p>}
        </div>
      )}
      {shown && (
        <Sheet key={shown.productId} side="right" title={moving ? 'Cambiar la sección' : 'En Mercado Libre'} onClose={() => { move(false); close('publicacion'); }}>
          {moving ? (
            <div className="meli-workspace pb-6">
              <button type="button" onClick={() => move(false)} className={`${LINK} mb-3 inline-flex min-h-11 items-center gap-1 text-sm`}><ChevronLeft aria-hidden="true" className="size-4" />Volver a la publicación</button>
              <Suspense fallback={<Skeleton className="h-40" />}><SectionForm listing={shown} close={() => move(false)} changed={readListings} /></Suspense>
            </div>
          ) : <ListingView row={shown} config={config} connected={connected} onSend={() => sendOne(shown.productId)} onFicha={() => openFicha(`product:${shown.productId}`)} onEdit={() => editPart(shown.productId)} onSection={() => move(true)} />}
        </Sheet>
      )}
      <Suspense fallback={null}>
        {edited && <PartSheet id={edited.id} onClose={() => edit(undefined)} onSaved={() => { void readListings(); edited.saved?.(); }} />}
        {order && config && <SaleSheet key={order} config={config} id={order} onClose={() => close('venta')} />}
      </Suspense>
    </>
  );
}

export default function MeliPage() {
  return <Suspense fallback={<Waiting />}><Screen /></Suspense>;
}
