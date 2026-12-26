import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import type { ListingRow, MeliConfig, MeliOrderRow } from '../src/app/admin/meli/types';
import { analyze, paidSales } from '../src/lib/meli/analytics';
import { buildPlan, defaults } from '../src/lib/meli/planning';
import { LISTING_VIEWS, saleState, shipmentState } from '../src/lib/panel/meli';
import { sentence, sentences } from '../src/lib/panel/period';
import { inside, saying } from './shown';

Object.assign(globalThis, { React });
const NOW = Date.parse('2026-12-26T17:00:00Z'), DAY = 86_400_000;
const read = (view: React.ReactElement) => renderToString(view).replace(/<!-- -->/g, '').replace(/\u00a0/g, ' ').replace(/&nbsp;/g, ' ');
const words = (view: React.ReactElement) => read(view).replace(/<style[^]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

const part = (change: Partial<ListingRow> = {}): ListingRow => ({ productId: 'p1', productName: 'FILTRO DE ACEITE PULSAR 200 NS', basePrice: 10_000, cost: 6_000, meliPrice: 14_000, meliItemId: 'MCO1', meliExport: true, stock: 3, syncState: 'synced', resyncReasons: [], localStatus: 'ACTIVE',
  meliVisitsTotal: 50, meliVisitsCheckedAt: new Date(NOW).toISOString(), ...change });
const sale = (id: string, daysAgo: number, change: Partial<MeliOrderRow> = {}): MeliOrderRow => ({ meliOrderId: id, status: 'paid', createdAt: new Date(NOW), purchaseCost: null, operatingCost: null, realShippingCost: 1_000, realCommission: 500, basePrice: 5_000,
  rawPayload: { total_amount: 40_000, date_created: new Date(NOW - daysAgo * DAY).toISOString(), order_items: [{ quantity: 1, item: { id: 'MCO1', title: 'FILTRO DE ACEITE PULSAR 200 NS' } }], buyer: { first_name: 'Ana', last_name: 'Ruiz' }, shipping: { receiver_address: { city: 'Rionegro', state: 'Antioquia' } } } as MeliOrderRow['rawPayload'], ...change });
const orders = [sale('900', 1), sale('901', 3), sale('800', 35)], paid = paidSales(orders, null);
const config = { fixedCostMode: 'operating', fixedCostCOP: 1_000, extraMarginPercent: 0, defaultListingType: 'gold_special', meliShippingCostCOP: 10_000, freeShippingThresholdCOP: 60_000 } as MeliConfig;
const nothing = () => {};

test('una frase que termina en «p. m.» no lleva otro punto', () => {
  assert.equal(sentence('Sincronizado hoy a las 4:07 p. m.'), 'Sincronizado hoy a las 4:07 p. m.');
  assert.equal(sentence('Aún no se ha sincronizado'), 'Aún no se ha sincronizado.');
  assert.equal(sentences(['Falta Marca', 'La descripción no puede llevar enlaces.']), 'Falta Marca. La descripción no puede llevar enlaces.');
});

test('una venta dice cómo está y dónde va su paquete', () => {
  const { rawPayload } = orders[0];
  assert.deepEqual(saleState(orders[0]), { label: 'Pagada', tone: 'good' });
  assert.deepEqual(saleState({ status: 'paid', rawPayload: { ...rawPayload, payments: [{ status: 'approved', transaction_amount_refunded: 5_000 }] } }), { label: 'Con reembolso', tone: 'warn' });
  assert.deepEqual(saleState({ status: 'cancelled', rawPayload }), { label: 'Cancelada', tone: 'calm' });
  assert.deepEqual(saleState({ status: 'algo_nuevo', rawPayload }), { label: 'Sin estado', tone: 'calm' });
  assert.equal(shipmentState({ status: 'ready_to_ship', substatus: 'printed' }).label, 'Por entregar al transportador');
  assert.equal(shipmentState({ status: 'ready_to_ship', substatus: 'in_hub' }).label, 'En camino');
  assert.equal(shipmentState({ status: 'not_delivered' }).tone, 'bad');
  assert.equal(shipmentState(null).label, 'Sin consultar');
});

test('los resultados se comparan con pesos, no con porcentajes de tres ventas', async () => {
  const { MeliPerformance } = await import('../src/app/admin/meli/components/MeliPerformance');
  const text = words(React.createElement(MeliPerformance, { view: analyze(paid, 30, NOW), days: 30, setDays: nothing, report: nothing }));
  assert.match(text, /Del 27 de noviembre al 26 de diciembre/);
  assert.match(text, /Vendido \$ ?80\.000 2 ventas Antes: \$ ?40\.000/);
  assert.match(text, /Recibes \$ ?77\.000/);
  // Without what the parts cost there is no profit to tell, and it says what is missing.
  assert.match(text, /Ganancia Falta el costo de 2 ventas/);
  assert.doesNotMatch(text, /%/);
  const alone = words(React.createElement(MeliPerformance, { view: analyze(paid.slice(0, 1), 30, NOW), days: 30, setDays: nothing, report: nothing }));
  assert.match(alone, /1 venta Antes: sin ventas/);
});

test('lo que hay que revisar dice qué falta, y los repuestos sin costo van en una sola línea', async () => {
  const { default: MeliInsights } = await import('../src/app/admin/meli/components/MeliInsights');
  const products = [part(), part({ productId: 'p2', meliItemId: 'MCO2', cost: null }), part({ productId: 'p3', meliItemId: 'MCO3', cost: null })];
  const view = React.createElement(MeliInsights, { sales: paid.slice(0, 2), all: paid, products, now: NOW, target: 10, setTarget: nothing, editOrder: nothing, editProduct: nothing, refreshVisits: nothing, refreshing: false, busy: false });
  const text = words(view);
  assert.match(text, /Filtro de aceite Pulsar 200 NS Venta 900, ayer\. Falta el costo de compra y la preparación\./);
  assert.match(text, /2 de 3 repuestos no tienen costo de compra/);
  assert.match(read(view), /href="\/admin\/products\?ver=sin-costo"/);
  assert.match(text, /Por revisar \(2\)/);
});

test('los cambios por enviar van en una sola línea, no en una lista de cien', async () => {
  const { default: MeliControl } = await import('../src/app/admin/meli/components/MeliControl');
  const listings = [...[1, 2, 3, 4, 5].map((id) => part({ productId: `p${id}`, productName: `BUJIA ${id}`, syncState: 'out_of_sync' })), part({ productId: 'p9', productName: 'GUAYA DE EMBRAGUE', stock: 0, syncState: 'out_of_sync' })];
  const text = words(React.createElement(MeliControl, { listings, orders: [{ ...orders[0], stockState: 'shortage' }], config, now: NOW, days: 30, setDays: nothing, inspect: nothing, openCosts: nothing, report: nothing, refreshVisits: nothing, refreshing: false, refresh: async () => {}, settings: nothing, changes: nothing }));
  // The same number that its button leads to.
  assert.equal(listings.filter(LISTING_VIEWS.find(({ id }) => id === 'cambios')!.holds).length, 6);
  assert.match(text, /6 publicaciones con cambios por enviar/);
  assert.doesNotMatch(text, /Buj[ií]a \d/);
  assert.match(text, /Guaya de embrague Agotado en tu tienda/);
  assert.match(text, /Venta 900 No alcanzaban las unidades/);
});

test('las ventas muestran primero qué se vendió', async () => {
  const { default: MeliSalesTab } = await import('../src/app/admin/meli/components/MeliSalesTab');
  const text = words(React.createElement(MeliSalesTab, { now: NOW, open: nothing, connected: true, config, orders: orders.slice(0, 1), ordersLoading: false, orderDateRange: null, setOrderDateRange: nothing, syncingOrders: false, handleSyncOrdersFromMeli: async () => {} }));
  assert.match(text, /Venta Estado Comprador Valor/);
  assert.match(text, /Filtro de aceite Pulsar 200 NS ayer a las 12:00 p\. m\., venta 900/);
  assert.match(text, /Ana Ruiz Rionegro, Antioquia/);
  assert.doesNotMatch(text, /Destino|Acción/);
  // All the sales come, not the last fifty.
  assert.doesNotMatch(text, /últimas 50/);
  assert.match(text, /Vendido \$ 40\.000 1 venta pagada Comisión \$ [\d.]+ [\d,]+ % de lo vendido/);
  // The newest first, by the day it was sold and not by the day it was brought.
  const both = words(React.createElement(MeliSalesTab, { now: NOW, open: nothing, connected: true, config, orders: [sale('800', 35), sale('900', 1)], ordersLoading: false, orderDateRange: null, setOrderDateRange: nothing, syncingOrders: false, handleSyncOrdersFromMeli: async () => {} }));
  assert.ok(both.indexOf('venta 900') < both.indexOf('venta 800'), both);
});

test('el detalle de una venta dice qué se vendió, a quién y cuánto queda', async () => {
  const { SaleView } = await import('../src/app/admin/meli/components/SaleSheet');
  const { rawPayload } = orders[0], address = { street_name: 'Calle 40', street_number: '52-10', comment: 'Portería', city: { name: 'Rionegro' }, state: { name: 'Antioquia' }, receiver_name: 'Ana Ruiz', receiver_phone: '3001234567' };
  const order = { meliOrderId: '900', status: 'paid', createdAt: new Date(NOW).toISOString(), realCommission: 5_000, realShippingCost: 8_000, purchaseCost: 12_000, operatingCost: 500, labelShipmentId: '777',
    rawPayload: { ...rawPayload, order_items: [{ quantity: 2, unit_price: 20_000, item: { id: 'MCO1', title: 'FILTRO DE ACEITE PULSAR 200 NS' }, localProduct: { id: 'p1', name: 'FILTRO DE ACEITE PULSAR 200 NS', stock: 1 } }] }, shipment: { status: 'ready_to_ship', substatus: 'printed', receiver_address: address, tracking_number: '45001' } };
  const view = React.createElement(SaleView, { order: order as unknown as React.ComponentProps<typeof SaleView>['order'], config, now: NOW }), text = words(view);
  assert.match(text, /Pagada ayer a las/);
  assert.match(text, /Por entregar al transportador/);
  assert.match(text, /Calle 40 52-10 Portería Rionegro, Antioquia/);
  assert.match(text, /Filtro de aceite Pulsar 200 NS 2 × \$ ?20\.000 Te queda 1 unidad/);
  assert.match(text, /Comisión -\$ ?5\.000 Envío -\$ ?8\.000 Recibes \$ ?27\.000 Lo que te costó -\$ ?12\.500 Ganaste \$ ?14\.500/);
  assert.match(read(view), /href="\/admin\/products\?edit=p1"/);
  const cancelled = words(React.createElement(SaleView, { order: { ...order, status: 'cancelled', shipment: null, labelShipmentId: null } as unknown as React.ComponentProps<typeof SaleView>['order'], config, now: NOW }));
  assert.match(cancelled, /Cancelada/);
  assert.doesNotMatch(cancelled, /Recibes|Ganaste|Por entregar/);
});

test('el reporte usa las mismas palabras que las ventas', async () => {
  const { default: MeliNetReportTab } = await import('../src/app/admin/meli/components/MeliNetReportTab');
  const text = words(React.createElement(MeliNetReportTab, { days: 30, now: NOW, setDays: nothing, listings: [part()], orders, config, status: null }));
  assert.match(text, /Venta Vendido Comisión Envío Recibes Te costó Preparación Ganancia/);
  assert.match(text, /Filtro de aceite Pulsar 200 NS 25 de diciembre, venta 900/);
  assert.match(text, /Falta el costo/);
});

test('el Excel del plan se entiende sin explicaciones y escribe la plata en pesos', async () => {
  const { planBook } = await import('../src/app/admin/meli/components/planWorkbook');
  const { buildPlan, defaults } = await import('../src/lib/meli/planning');
  const { initialGoals } = await import('../src/lib/meli/portfolio');
  const offer = { itemId: 'MCO1', name: 'FILTRO DE ACEITE PULSAR 200 NS', cost: 6_000, stock: 1, combo: false, status: 'ACTIVE', price: 14_000, guard: null, components: [{ id: 'a', quantity: 1 }] };
  const plan = buildPlan(paid, [offer], [{ id: 'a', name: 'FILTRO DE ACEITE PULSAR 200 NS', cost: 6_000, stock: 1, sku: 'FA' }], [], defaults, NOW);
  const book = await planBook(plan, defaults, initialGoals, {}, new Map());
  assert.deepEqual(book.worksheets.map((sheet) => sheet.name), ['Resumen', 'Qué comprar', 'Más vendido', 'Avisos', 'Qué deja más', 'Unidades por día', 'Pedidos']);
  const [summary, buys, best] = book.worksheets;
  const value = (name: string) => { let found: { value: unknown; numFmt?: string } | undefined; summary.eachRow((row) => { if (row.getCell(1).value === name) found = row.getCell(2); }); return found; };
  assert.equal(value('Vendido')?.value, 80_000);
  assert.match(value('Vendido')?.numFmt ?? '', /\$/);
  assert.match(value('Te cuesta')?.numFmt ?? '', /\$/);
  assert.doesNotMatch(value('Unidades por comprar')?.numFmt ?? '', /\$/);
  const head = (sheet: typeof buys) => (sheet.getRow(1).values as string[]).slice(1);
  assert.deepEqual(head(buys).slice(0, 2), ['Repuesto', 'Referencia']);
  for (const [sheet, name, amount] of [[buys, 'Te cuesta', plan.stock[0].amount], [best, 'Vendido', 80_000]] as const) {
    const cell = sheet.getRow(2).getCell(head(sheet).indexOf(name) + 1);
    assert.equal(cell.value, amount);
    assert.match(cell.numFmt, /\$/);
  }
  assert.equal(buys.getRow(2).getCell(1).value, 'Filtro de aceite Pulsar 200 NS');
  assert.equal(best.getRow(2).getCell(1).value, 'De los más vendidos');
});

test('si la sesión termina, lo dice en vez de mostrar un código', async () => {
  const { channel } = await import('../src/app/admin/meli/components/channelTools');
  const real = globalThis.fetch, answers = (status: number, body: unknown) => { globalThis.fetch = (async () => Response.json(body, { status })) as typeof fetch; };
  try {
    answers(401, { error: 'Unauthorized' });
    await assert.rejects(channel({ action: 'catalog' }), { message: 'Tu sesión terminó. Vuelve a entrar al panel.', status: 401 });
    answers(403, { error: 'Mercado Libre no da permiso para esto. Conecta la cuenta otra vez en Ajustes.' });
    await assert.rejects(channel({ action: 'catalog' }), { message: 'Mercado Libre no da permiso para esto. Conecta la cuenta otra vez en Ajustes.', status: 403 });
    answers(200, [{ key: 'product:a' }]);
    assert.deepEqual(await channel({ action: 'catalog' }), [{ key: 'product:a' }]);
  } finally { globalThis.fetch = real; }
});

// The owner is not an accountant nor speaks to machines. Neither do the notices that come from the server.
test('Mercado Libre habla con las palabras del taller', () => {
  // The sections of Mercado Libre keep the names that it gave them.
  const files = ['src/app/admin/meli', 'src/lib/meli', 'src/app/api/admin/meli', 'src/app/api/meli', 'src/app/api/cron'].flatMap(inside).filter((file) => !file.endsWith('partCategory.ts'));
  const technical = /\bvs\.|\S COP\b|\bCOP \S|[ >]uds?\.|\bSKU\b|\bROAS\b|\bCTR\b|[Cc]ontribuci[oó]n|[ >][Nn]et[oa]\b|[Ff]lete|[Ee]nlazad|[Tt]icket|Clase [ABC]\b|[Ss]tock|[Pp]unto de pedido|[Cc]otiza|Bogotá$|\bMeLi\b|\bKits?\b|\b[Óó]rdenes\b|\b[Oo]rden\b|[Cc]onciliaci|[Ee]xistencias|[Pp]lantilla|[Aa]nunciante|[Cc]omposici[oó]n|[Vv][ií]nculo|[Ll]ogística|·/;
  assert.deepEqual(saying(files, technical), []);
});

test('el plan dice qué comprar, o que no hace falta nada', async () => {
  const { PlanFacts, StockRow } = await import('../src/app/admin/meli/components/MeliPlan');
  const name = 'FILTRO DE ACEITE PULSAR 200 NS', planFor = (stock: number, sales = paid, cost: number | null = 6_000) => buildPlan(sales,
    [{ itemId: 'MCO1', name, stock, price: 14_000, cost, status: 'ACTIVE', combo: false, components: [{ id: 'p1', quantity: 1 }], guard: null }], [{ id: 'p1', name, sku: 'DT1', stock, cost }], [part()], defaults, NOW);
  const facts = (plan: ReturnType<typeof planFor>) => words(React.createElement(PlanFacts, { plan })), row = (plan: ReturnType<typeof planFor>) => words(React.createElement(StockRow, { part: plan.stock[0] }));

  assert.match(facts(planFor(1)), /Por comprar 1 unidad De 1 repuesto Te cuesta \$ 6\.000 Con los costos guardados/);
  assert.match(facts(planFor(1, paid, null)), /Te cuesta Falta el costo Falta el costo de 1 repuesto/);
  assert.match(row(planFor(1)), /Te queda 1 .*Comprar cuando Quede 1 Comprar 1 unidad Te cuesta \$ 6\.000/);
  assert.match(row(planFor(1, [paid[0]])), /Te queda 1 .*Comprar cuando Se agote Comprar Nada por ahora/);

  const calm = planFor(40);
  assert.match(facts(calm), /Por comprar Nada por ahora Lo que tienes alcanza/);
  assert.doesNotMatch(facts(calm), /0 unidades|0 repuestos|Te cuesta|0 urgentes/, 'sin nada por comprar no hay ceros que leer');
  assert.match(row(calm), /Te quedan 40 Te alcanza para Más de un año .*Comprar Nada por ahora Te cuesta —/);
  assert.match(facts(planFor(40, [])), /Por comprar Nada por ahora Sin ventas no hay con qué calcularlo/);
  assert.match(facts({ ...calm, signals: [] }), /Avisos Ninguno Nada por revisar/);
});
