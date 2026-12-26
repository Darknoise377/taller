import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { toast } from 'sonner';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { NextRequest } from 'next/server';
import { COOKIE_NAME } from '../src/config/admin';
import { signAdminToken } from '../src/lib/auth/jwt';
import type { ListingRow, MeliConfig } from '../src/app/admin/meli/types';
import { detectResyncReasons } from '../src/lib/meli/outOfSync';
import { areaOf, comboListing, lastSyncWords, LISTING_VIEWS, listingAction, listingProfit, listingWords, MELI_AREAS, partFrom, readMeliSettings, syncWords } from '../src/lib/panel/meli';
import type { PanelCombo } from '../src/lib/panel/combos';

Object.assign(globalThis, { React });
const day = (text: string) => new Date(`${text}T12:00:00Z`);

test('cada parte de Mercado Libre tiene su dirección', () => {
  assert.equal(areaOf(partFrom('despachos')).id, 'ventas');
  assert.equal(partFrom('algo que no existe'), 'productos');
  assert.equal(partFrom(null), 'productos');
  // What the other screens link to opens where it says.
  const known = MELI_AREAS.flatMap(({ parts }) => parts.map(({ id }) => id as string)), files = ['src/lib/panel/attention.ts', 'src/app/admin/HomeView.tsx', 'src/app/admin/orders/page.tsx'];
  const linked = files.flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/\/admin\/meli\?ver=([a-z-]+)/g)].map(([, part]) => part));
  assert.ok(linked.length > 5);
  assert.deepEqual(linked.filter((part) => !known.includes(part)), []);
});

// 106 parts said that they had changes to send, and only one did.
test('solo faltan cambios cuando el precio o las unidades son otros', () => {
  const sent = { productUpdatedAt: day('2026-12-20'), lastSyncAt: day('2026-12-01'), basePrice: 10_000, stock: 5, meliItemId: 'MCO1', storedMeliPrice: 15_000, syncedProductPrice: 10_000, syncedProductStock: 5 };
  assert.deepEqual(detectResyncReasons(sent), []);
  assert.deepEqual(detectResyncReasons({ ...sent, stock: 4 }), ['Las unidades cambiaron: allá hay 5 y en la tienda 4.']);
  assert.deepEqual(detectResyncReasons({ ...sent, basePrice: 12_000 }), ['El precio de la tienda cambió.']);
  assert.deepEqual(detectResyncReasons({ ...sent, expectedMeliPrice: 18_000 }).map((reason) => reason.replace(/\u00a0/g, ' ')), ['Con tus ajustes, allá debería costar cerca de $ 18.000.']);
});

const product = { id: 'p1', name: 'FILTRO DE ACEITE', price: 10_000, cost: 6_000, stock: 5, category: 'MOTOR', imageUrl: '/f.jpg', updatedAt: day('2026-12-20'), meliExport: true, meliListingType: null,
  meliListing: { meliItemId: 'MCO1', status: 'ACTIVE', meliPrice: 15_000, priceGuard: null, quote: null, lastSyncAt: day('2026-12-01'), syncedProductPrice: 10_000, syncedProductStock: 5, meliVisitsTotal: 9, meliVisitsCheckedAt: day('2026-12-01'), meliPermalink: 'https://articulo.mercadolibre.com.co/x', meliCategoryId: null, meliCategoryName: null, meliCategoryPath: null } };
let settings: object | null = null, broken = false;
Object.assign(globalThis, { prisma: { meliToken: { findUnique: async () => { if (broken) throw new Error('connect ECONNREFUSED'); return null; } }, product: { findMany: async () => [product] }, meliConfig: { findUnique: async () => settings, findFirst: async () => settings } } });

test('sin confirmar el costo fijo no se dice que el precio esté mal', async () => {
  const { loadAdminMeliListings } = await import('../src/lib/meli/adminListings');
  const config = { id: 1, extraMarginPercent: 0, fixedCostCOP: 3500, defaultListingType: 'gold_special', meliShippingCostCOP: 10_000, freeShippingThresholdCOP: 60_000 };
  settings = { ...config, fixedCostMode: 'unconfirmed' };
  const [row] = await loadAdminMeliListings({});
  assert.deepEqual([row.syncState, row.resyncReasons, row.imageUrl], ['synced', [], '/f.jpg']);
  settings = { ...config, fixedCostMode: 'operating' };
  const [ready] = await loadAdminMeliListings({});
  assert.equal(ready.syncState, 'out_of_sync');
  assert.match(ready.resyncReasons[0], /allá debería costar/);
});

const row = (change: Partial<ListingRow> = {}): ListingRow => ({ productId: 'p1', productName: 'FILTRO DE ACEITE', basePrice: 10_000, cost: 6_000, meliPrice: 20_000, meliItemId: 'MCO1', localStatus: 'ACTIVE', meliExport: true, stock: 5, syncState: 'synced', resyncReasons: [], imageUrl: null, ...change });
const config = { fixedCostMode: 'operating', fixedCostCOP: 1_000, extraMarginPercent: 0, defaultListingType: 'gold_special', meliShippingCostCOP: 10_000, freeShippingThresholdCOP: 60_000 } as MeliConfig;

test('cada publicación dice cómo está y qué le falta', () => {
  assert.deepEqual(listingWords(row()), { label: 'Activa', tone: 'good' });
  assert.deepEqual(listingWords(row({ syncState: 'out_of_sync', resyncReasons: ['El precio de la tienda cambió.'] })), { label: 'Activa', tone: 'good', needs: 'El precio de la tienda cambió.' });
  assert.deepEqual(listingWords(row({ meliItemId: undefined, localStatus: undefined, syncState: 'pending' })), { label: 'Por publicar', tone: 'warn' });
  assert.deepEqual(listingWords(row({ meliItemId: undefined, localStatus: undefined, meliExport: false })), { label: 'Sin publicar', tone: 'calm' });
  const paused = { statusLabel: 'Pausada', statusDetail: 'Sin stock en Mercado Libre', pauseReason: 'Sin stock en Mercado Libre', health: 'warning' } as ListingRow['live'];
  assert.deepEqual(listingWords(row({ syncState: 'issues', live: paused })), { label: 'Pausada', tone: 'warn', needs: 'Sin stock en Mercado Libre' });
  assert.equal(listingAction(row()), undefined);
  assert.equal(listingAction(row({ syncState: 'out_of_sync' })), 'Enviar los cambios');
  assert.equal(listingAction(row({ meliItemId: undefined, syncState: 'pending' })), 'Publicar');
});

test('lo que queda de una venta descuenta comisión, envío, costo fijo y compra', () => {
  // 20.000 − 16,5 % − 1.000 − 6.000.
  assert.deepEqual(listingProfit(row(), config), { price: 20_000, commission: 3_300, fixed: 1_000, shipping: 0, cost: 6_000, left: 9_700, quoted: false });
  assert.equal(listingProfit(row({ cost: null }), config), 'sin-costo');
  assert.equal(listingProfit(row(), { ...config, fixedCostMode: 'unconfirmed' }), 'sin-ajustes');
});

const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
const show = (element: React.ReactElement) => renderToString(React.createElement(AppRouterContext.Provider, { value: router as never }, element)).replace(/<!-- -->/g, '').replace(/\u00a0/g, ' ');

test('la lista de publicaciones se entiende sin conocer Mercado Libre', async () => {
  const { default: MeliListings } = await import('../src/app/admin/meli/components/MeliListings');
  const list = [row({ meliVisitsTotal: 9 }), row({ productId: 'p2', productName: 'DISCO DE FRENO', syncState: 'out_of_sync', resyncReasons: ['El precio de la tienda cambió.'] }), row({ productId: 'p3', productName: 'PASTILLA', meliItemId: undefined, localStatus: undefined, meliExport: false })];
  const view = (id: string, connected = true) => show(React.createElement(MeliListings, { listings: list, config, connected, view: LISTING_VIEWS.find((one) => one.id === id)!, search: '', refreshing: false, onView() {}, onSearch() {}, onOpen() {}, onRefresh() {}, onSend() {}, onCorregir() {}, onSettings() {} }));
  assert.match(view('todos'), /Todos[^]*3[^]*Filtro de aceite[^]*\$ 20\.000[^]*\$ 9\.700[^]*Activa/);
  assert.match(view('cambios'), /Enviar los cambios de 1 repuesto[^]*Disco de freno[^]*El precio de la tienda cambió/);
  assert.doesNotMatch(view('cambios'), /Filtro de aceite/);
  assert.doesNotMatch(view('todos') + view('fuera'), /Re-sync|sync|MeLi|producto\(s\)|exportado/i);
  assert.match(view('publicar'), /No hay repuestos esperando/);
});

test('la sincronización cuenta lo que hizo', () => {
  assert.equal(syncWords({ syncedProducts: 3, syncedCombos: 1 }), 'Revisamos tus ventas y enviamos las unidades de 3 repuestos y 1 combo.');
  assert.equal(syncWords({ syncedProducts: 0, syncedCombos: 2 }), 'Revisamos tus ventas y enviamos las unidades de 2 combos.');
  assert.equal(syncWords({}), 'Revisamos tus ventas. Las unidades ya estaban al día.');
  const now = Date.parse('2026-12-26T15:00:00Z');
  assert.equal(lastSyncWords({ timestamp: '2026-12-26T03:32:00Z', errorsCount: 0 }, now), 'Sincronizado ayer a las 10:32\u00a0p.\u00a0m.');
  assert.equal(lastSyncWords({ timestamp: '2026-12-26T14:05:00Z', errorsCount: 1 }, now), 'Sincronizado hoy a las 9:05\u00a0a.\u00a0m., con 1 aviso');
  assert.equal(lastSyncWords(undefined, now), 'Aún no se ha sincronizado');
});

test('si no se puede sincronizar, se dice por qué y sin palabras técnicas', async (t) => {
  t.mock.method(console, 'error', () => {});
  process.env.CRON_SECRET = 'clave-de-prueba';
  const { POST } = await import('../src/app/api/cron/meli-sync/route');
  const ask = async () => { const answer = await POST(new NextRequest('http://localhost/api/cron/meli-sync', { method: 'POST', headers: { authorization: 'Bearer clave-de-prueba' } })); return [answer.status, (await answer.json()).error]; };
  assert.deepEqual(await ask(), [409, 'Conecta tu cuenta de Mercado Libre para sincronizar.']);
  broken = true;
  assert.deepEqual(await ask(), [500, 'No se pudo terminar la sincronización. Intenta otra vez en unos minutos.']);
  broken = false;
});

test('desde el panel solo sincroniza un administrador', async () => {
  const { POST } = await import('../src/app/api/cron/meli-sync/route');
  const ask = async (cookie?: string) => (await POST(new NextRequest('http://localhost/api/cron/meli-sync', { method: 'POST', ...(cookie && { headers: { cookie } }) }))).status;
  const session = async (role: 'VENDEDOR' | 'ADMIN') => `${COOKIE_NAME}=${await signAdminToken({ email: 'qa@tienda.test', userId: 'qa', role })}`;
  assert.equal(await ask(), 401);
  assert.equal(await ask(await session('VENDEDOR')), 403);
  assert.equal(await ask(await session('ADMIN')), 409, 'pasa y dice que falta conectar la cuenta');
});

test('sin confirmar el costo fijo, la lista dice qué falta y lleva a decirlo', async () => {
  const { default: MeliListings } = await import('../src/app/admin/meli/components/MeliListings');
  const view = (fixedCostMode: MeliConfig['fixedCostMode'], connected = true) => show(React.createElement(MeliListings, { listings: [row()], config: { ...config, fixedCostMode }, connected, view: LISTING_VIEWS[0], search: '', refreshing: false, onView() {}, onSearch() {}, onOpen() {}, onRefresh() {}, onSend() {}, onCorregir() {}, onSettings() {} }));
  assert.match(view('unconfirmed'), /Falta decir qué cubre el costo fijo[^]*<button[^>]*>Ir a Ajustes</);
  assert.doesNotMatch(view('operating') + view('unconfirmed', false), /Falta decir/);
});

test('los ajustes se revisan antes de guardarlos', () => {
  const written = { defaultListingType: 'gold_special', freeInstallments: 3, extraMarginPercent: 5, fixedCostMode: 'operating' as const, logisticType: null, fixedCostCOP: 3_500, meliShippingCostCOP: 10_000, freeShippingThresholdCOP: 60_000 };
  assert.deepEqual(readMeliSettings(written), { data: written });
  assert.deepEqual(readMeliSettings({ ...written, fixedCostCOP: null }), { error: 'Escribe el costo fijo por venta. Si no tienes, pon 0.' });
  assert.deepEqual(readMeliSettings({ ...written, extraMarginPercent: 85 }), { error: 'La ganancia adicional va de 0 a 79.' });
  assert.deepEqual(readMeliSettings({ ...written, meliShippingCostCOP: null }), { error: 'Escribe cuánto te descuentan por el envío gratis.' });
});

const combo = (change: Partial<PanelCombo> = {}): PanelCombo => ({
  id: 'c1', slug: 'kit', name: 'KIT DE ARRASTRE', description: '', price: 80_000, imageUrl: null, images: [], isActive: true, isFeatured: false, stock: 10, expiresAt: null, surpriseGift: null, sold: 0,
  items: [{ productId: 'p1', quantity: 2, product: { name: 'CADENA', price: 50_000, stock: 5, cost: 30_000 } }], meliExport: true, meliTitle: null, meliListingType: 'gold_special', meliListing: null, ...change,
});

test('un combo se vende allá según las piezas que hay', () => {
  assert.deepEqual(comboListing(combo(), config), { units: 2, price: 109_000, label: 'Por publicar', tone: 'warn', action: 'Publicar' });
  assert.deepEqual(comboListing(combo({ meliListing: { meliItemId: 'MCO9', status: 'ACTIVE', meliPermalink: null } }), config), { units: 2, price: 109_000, label: 'Activa', tone: 'good', action: 'Enviar los cambios' });
  assert.deepEqual(comboListing(combo({ meliExport: false }), config), { units: 2, price: 109_000, label: 'No se vende allá', tone: 'calm' });
  const empty = comboListing(combo({ stock: 0 }), config);
  assert.deepEqual([empty.units, empty.action, empty.needs], [0, undefined, 'Sin unidades para publicarlo']);
  assert.equal(comboListing(combo(), { ...config, fixedCostMode: 'unconfirmed' }).price, undefined);
  assert.equal(comboListing(combo({ meliTitle: 'Kit en OFERTA' }), config).needs, 'Su título tiene palabras que Mercado Libre no permite');
});

test('las partes se ven por grupos y se sabe en cuál se está', async () => {
  const { default: MeliNav } = await import('../src/app/admin/meli/components/MeliNav');
  const html = show(React.createElement(MeliNav, { part: 'despachos', counts: { corregir: 25, productos: 3 }, onGo() {} }));
  assert.match(html, /aria-selected="true"[^>]*aria-controls="parte-ventas"/);
  assert.match(html, /aria-pressed="true"[^>]*>Despachos</);
  assert.doesNotMatch(html, />Corregir/);
  assert.match(show(React.createElement(MeliNav, { part: 'corregir', counts: { corregir: 25 }, onGo() {} })), /aria-pressed="true"[^>]*>Corregir \(25\)</);
  // Ajustes has only one part: there is nothing to choose.
  assert.doesNotMatch(show(React.createElement(MeliNav, { part: 'ajustes', counts: {}, onGo() {} })), /role="group"/);
});

test('una publicación dice por qué gana lo que gana y qué se puede hacer con ella', async () => {
  const { default: ListingView } = await import('../src/app/admin/meli/components/ListingView');
  const actions = { onSend: async () => 'ok', onSection() {}, onFicha() {}, onEdit() {} };
  const view = (change: Partial<ListingRow>, connected = true) => show(React.createElement(ListingView, { row: row(change), config, connected, ...actions }));
  const html = view({ syncState: 'out_of_sync', resyncReasons: ['El precio de la tienda cambió.'], meliCategoryPath: 'Repuestos > Motos > Filtros', meliVisitsTotal: 9 });
  assert.match(html, /El precio de la tienda cambió[^]*Precio allá[^]*\$ 20\.000[^]*Comisión[^]*\$ 3\.300[^]*Lo que te costó[^]*\$ 6\.000[^]*Te quedan[^]*\$ 9\.700/);
  assert.match(html, /Repuestos &gt; Motos &gt; Filtros[^]*9 visitas/);
  assert.match(html, /Enviar los cambios</);
  assert.match(view({ cost: null }), /cuánto te costó/);
  assert.doesNotMatch(view({ syncState: 'out_of_sync' }, false), /Enviar los cambios</);
  assert.match(view({ meliItemId: undefined, localStatus: undefined, syncState: 'pending' }), /Publicar</);
});

test('los avisos del módulo salen como los del resto del panel', async () => {
  const { message } = await import('../src/app/admin/meli/components/notify'), said: unknown[] = [];
  const real = { success: toast.success, error: toast.error, warning: toast.warning, loading: toast.loading };
  Object.assign(toast, Object.fromEntries(Object.keys(real).map((kind) => [kind, (text: string, options: object) => { said.push([kind, text, options]); return 1; }])));
  message.success('Guardado');
  message.error('No se pudo', 8);
  message.open({ type: 'warning', content: 'Revisa', key: 'envio', duration: 6 });
  message.loading({ content: 'Enviando', key: 'envio' });
  Object.assign(toast, real);
  assert.deepEqual(said, [['success', 'Guardado', {}], ['error', 'No se pudo', { duration: 8_000 }], ['warning', 'Revisa', { id: 'envio', duration: 6_000 }], ['loading', 'Enviando', { id: 'envio' }]]);
});

test('lo enviado se cuenta sin palabras del oficio', async () => {
  const { sentWords } = await import('../src/lib/panel/meli');
  assert.equal(sentWords({ action: 'published' }), 'Publicado en Mercado Libre.');
  assert.equal(sentWords({ action: 'updated', text: 'kept' }), 'Precio y unidades enviados. El texto publicado se conservó: para cambiarlo, abre su ficha.');
  assert.equal(sentWords({ action: 'updated', notice: 'Falta una foto' }), 'Falta una foto');
  const { default: MeliListings } = await import('../src/app/admin/meli/components/MeliListings');
  const report = { sent: 11, failures: [{ productId: 'p2', name: 'DISCO DE FRENO', error: 'La sección no acepta ese precio.' }] };
  const html = show(React.createElement(MeliListings, { listings: [row()], config, connected: true, view: LISTING_VIEWS[1], search: '', refreshing: false, report, onView() {}, onSearch() {}, onOpen() {}, onRefresh() {}, onSend() {}, onCorregir() {}, onSettings() {} }));
  assert.match(html, /Enviamos 11 y 1 no se pudo[^]*Disco de freno[^]*La sección no acepta ese precio/);
});

test('lo que espera en «Corregir» lleva allá', async () => {
  const { default: MeliListings } = await import('../src/app/admin/meli/components/MeliListings');
  const list = [row({ productId: 'p3', productName: 'PASTILLA', meliItemId: undefined, localStatus: undefined, syncState: 'pending' })];
  const view = (connected: boolean) => show(React.createElement(MeliListings, { listings: list, config, connected, view: LISTING_VIEWS.find(({ id }) => id === 'publicar')!, search: '', refreshing: false, onView() {}, onSearch() {}, onOpen() {}, onRefresh() {}, onSend() {}, onCorregir() {}, onSettings() {} }));
  assert.match(view(true), /Publicarlos en conjunto/);
  assert.doesNotMatch(view(false), /Publicarlos en conjunto/);
});

test('los combos se publican desde su lista', async () => {
  const { MeliCombosView } = await import('../src/app/admin/meli/components/MeliCombos');
  const view = (combos: PanelCombo[], connected = true) => show(React.createElement(MeliCombosView, { combos, config, connected, onSend: async () => 'ok', onFicha() {} }));
  assert.match(view([combo()]), /href="\/admin\/combos\?combo=c1"[^]*Kit de arrastre[^]*Por publicar[^]*2 para vender[^]*\$ 109\.000[^]*Publicar</);
  assert.doesNotMatch(view([combo()], false), />Publicar</);
  assert.match(view([]), /Aún no hay combos/);
});

test('los ajustes piden solo lo que cambia el precio', async () => {
  const { default: MeliSettings } = await import('../src/app/admin/meli/components/MeliSettings');
  const saved = { ...config, id: 1, freeInstallments: 3, categoryMap: {} } as MeliConfig;
  const view = (change: Partial<MeliConfig> = {}, connected = true) => show(React.createElement(MeliSettings, { status: { connected, nickname: 'TIENDA' }, config: { ...saved, ...change }, onSave: async () => {}, onDisconnect: async () => {} }));
  assert.match(view(), /¿Qué cubre el costo fijo\?[^]*@TIENDA[^]*Desconectar[^]*Prueba un precio[^]*\$ 73\.100/);
  assert.match(view({ fixedCostMode: 'unconfirmed' }), /Falta decir qué cubre el costo fijo/);
  assert.match(view({}, false), /href="\/api\/meli\/auth"[^>]*>Conectar[^]*¿Qué cubre el costo fijo\?/);
  assert.doesNotMatch(view(), /uotas de referencia|umbral|token|sincroniza/i);
});
