import test from 'node:test';
import assert from 'node:assert/strict';
import { hourWords, lastMonths, monthOf, periodOf, readDays } from '../src/lib/panel/period';
import { between, bestSellers, bySlice, channelSales, partsSold, totals, webSales, type ChannelOrder, type WebOrder } from '../src/lib/panel/sales';

const now = Date.parse('2026-12-26T03:30:00Z'); // Bogotá, 25 de diciembre a las 22:30.
const at = (day: string) => Date.parse(`${day}T12:00:00-05:00`);

const web = (id: number, day: string, more: Partial<WebOrder> = {}): WebOrder => ({
  id, referenceCode: `ref-${id}`, status: 'APPROVED', paymentMethod: 'WOMPI', total: 60_000, shippingCost: 10_000, createdAt: new Date(at(day)),
  products: [{ productId: 'filtro', quantity: 2, unitPrice: 25_000, product: { name: 'FILTRO DE ACEITE NS200', cost: 15_000 } }], orderCombos: [], ...more,
});
const meli = (id: string, day: string, more: Partial<ChannelOrder> = {}, item = 'MCO1', gross = 90_000): ChannelOrder => ({
  meliOrderId: id, status: 'paid', shipmentId: `envio-${id}`, realCommission: 14_000, realShippingCost: 9_000,
  rawPayload: { total_amount: gross, date_created: new Date(at(day)).toISOString(), order_items: [{ quantity: 1, unit_price: gross, item: { id: item, title: 'Kit en Mercado Libre' } }] }, ...more,
});
const links = new Map([['MCO1', { kind: 'product' as const, id: 'kit', name: 'KIT DE ARRASTRE DOMINAR 400', cost: 50_000 }]]);

test('los períodos se cortan en días de Bogotá y se comparan con otro igual de largo', () => {
  assert.deepEqual([readDays('30'), readDays('365'), readDays('4'), readDays(null)], [30, 365, 90, 90]);
  const week = periodOf(7, now);
  assert.equal(new Date(week.start).toISOString(), '2026-12-19T05:00:00.000Z');
  assert.equal(week.end - week.start, week.previousEnd - week.previousStart);
  assert.deepEqual(week.slices.map(({ label }) => label), ['19 dic', '20 dic', '21 dic', '22 dic', '23 dic', '24 dic', '25 dic']);
  assert.equal(week.text, 'últimos 7 días');
  assert.equal(week.before, 'los 7 días anteriores');
});

test('noventa días se dibujan por semanas y un año por meses del calendario', () => {
  const quarter = periodOf(90, now);
  assert.equal(quarter.slices.length, 13);
  assert.equal(quarter.slices[0].start, quarter.start);
  assert.equal(quarter.slices.at(-1)!.title, '19 a 25 de diciembre');
  assert.ok(quarter.slices.every((slice, index) => !index || slice.start === quarter.slices[index - 1].end + 1), 'no se pierde ni se repite un día');
  const year = periodOf(365, now);
  assert.equal(year.slices.length, 12);
  assert.equal(new Date(year.start).toISOString(), '2026-01-01T05:00:00.000Z');
  assert.equal(year.slices.at(-1)!.title, 'diciembre de 2026');
  assert.equal(year.text, 'últimos 12 meses');
});

test('el mes en curso se compara con los mismos días del mes anterior', () => {
  const month = monthOf(now);
  assert.deepEqual([month.name, month.previousName], ['diciembre', 'noviembre']);
  assert.equal(new Date(month.start).toISOString(), '2026-12-01T05:00:00.000Z');
  assert.equal(new Date(month.previousEnd).toISOString(), '2026-11-26T03:30:00.000Z');
  // The 31st of March has no equal in February.
  const march = monthOf(Date.parse('2026-03-31T15:00:00Z'));
  assert.equal(march.previousEnd, march.start - 1);
  assert.deepEqual(lastMonths(3, now).map(({ label }) => label), ['oct', 'nov', 'dic']);
});

test('una venta de la página es un pedido pagado o enviado, sin el envío', () => {
  const sales = webSales([web(1, '2026-12-20'), web(2, '2026-12-21', { status: 'SHIPPED', paymentMethod: 'CONTRAENTREGA', total: 125_400, shippingCost: 0 }),
    web(3, '2026-12-22', { status: 'PENDING' }), web(4, '2026-12-22', { status: 'CANCELLED' }), web(5, '2026-12-22', { status: 'DECLINED' }),
    web(6, '2026-12-23', { paymentMethod: 'MERCADO_LIBRE' })]);
  assert.deepEqual(sales.map(({ id, value }) => [id, value]), [['1', 50_000], ['2', 125_400]]);
  assert.equal(sales[0].cost, 30_000);
  assert.equal(sales[0].charges, null, 'la página no sabe cuánto cobra Wompi');
});

test('una venta de Mercado Libre vale por su día de venta, y las devueltas no cuentan', () => {
  const sales = channelSales([meli('10', '2026-12-10'), meli('11', '2026-12-11', { status: 'cancelled' }),
    meli('12', '2026-12-12', { rawPayload: { ...meli('12', '2026-12-12').rawPayload, payments: [{ status: 'refunded' }] } })], links);
  assert.deepEqual(sales.map(({ id, value, charges, cost }) => [id, value, charges, cost]), [['10', 90_000, 23_000, 50_000]]);
  assert.equal(sales[0].time, at('2026-12-10'));
  assert.deepEqual(sales[0].lines, [{ kind: 'product', id: 'kit', name: 'KIT DE ARRASTRE DOMINAR 400', units: 1, value: 90_000 }]);
});

test('dos ventas en el mismo envío pagan una sola vez ese envío', () => {
  const pack = [meli('20', '2026-12-10', { shipmentId: 'uno', realShippingCost: 9_000 }, 'MCO1', 60_000), meli('21', '2026-12-10', { shipmentId: 'uno', realShippingCost: 9_000 }, 'MCO2', 30_000)];
  for (const order of pack) order.rawPayload!.pack_id = 77;
  const sales = channelSales(pack, links);
  assert.equal(sales.reduce((sum, { charges }) => sum + charges!, 0), 14_000 * 2 + 9_000);
  assert.deepEqual(sales.map(({ charges }) => charges! - 14_000), [6_000, 3_000]);
  assert.equal(sales[1].lines[0].name, 'Kit en Mercado Libre', 'lo que no está vinculado conserva el título de la publicación');
  assert.equal(sales[1].cost, null);
});

test('un cargo que Mercado Libre no ha informado se dice, no se inventa', () => {
  const [sale] = channelSales([meli('30', '2026-12-10', { realShippingCost: null })], links);
  assert.equal(sale.charges, null);
  assert.deepEqual(totals([sale]), { count: 1, units: 1, value: 90_000, charges: 0, charged: 0, chargedValue: 0, cost: 50_000, costed: 1, profit: 0, profited: 0 });
});

test('los totales suman los dos canales y la ganancia solo donde se conoce el costo', () => {
  const sales = [...webSales([web(1, '2026-12-20')]), ...channelSales([meli('10', '2026-12-10'), meli('11', '2026-12-11', {}, 'MCO9')], links)];
  const sum = totals(sales);
  assert.deepEqual([sum.count, sum.units, sum.value], [3, 4, 230_000]);
  assert.deepEqual([sum.charges, sum.charged, sum.chargedValue], [46_000, 2, 180_000]);
  assert.deepEqual([sum.profit, sum.profited], [50_000 - 30_000 + (90_000 - 23_000 - 50_000), 2]);
  assert.equal(between(sales, at('2026-12-11'), at('2026-12-31')).length, 2);
});

test('cada barra separa la página de Mercado Libre', () => {
  const sales = [...webSales([web(1, '2026-12-20')]), ...channelSales([meli('10', '2026-12-20'), meli('11', '2026-12-25')], links)];
  const bars = bySlice(sales, periodOf(7, now).slices);
  assert.deepEqual(bars.map(({ web, meli }) => [web.value, meli.value]), [[0, 0], [50_000, 90_000], [0, 0], [0, 0], [0, 0], [0, 0], [0, 90_000]]);
  assert.equal(bars[1].web.count, 1);
});

test('lo más vendido junta el mismo repuesto de los dos canales y reparte un cupón', () => {
  const sales = [
    ...webSales([web(1, '2026-12-20', { total: 45_000, shippingCost: 0, products: [{ productId: 'kit', quantity: 1, unitPrice: 50_000, product: { name: 'KIT DE ARRASTRE DOMINAR 400', cost: null } }] })]),
    ...channelSales([meli('10', '2026-12-20'), meli('11', '2026-12-21', {}, 'MCO5', 20_000)], links),
  ];
  const [first, second] = bestSellers(sales);
  assert.deepEqual([first.id, first.units, first.value, first.web, first.meli], ['kit', 2, 135_000, 1, 1]);
  assert.deepEqual([second.kind, second.id, second.units], ['other', 'MCO5', 1]);
});

test('un combo vendido gasta las unidades de sus repuestos', () => {
  const sales = webSales([web(1, '2026-12-20', { orderCombos: [{ comboId: 'combo', quantity: 2, unitPrice: 80_000, combo: { name: 'Combo de aceite' } }] })]);
  const { units, last } = partsSold(sales, new Map([['combo', [{ productId: 'filtro', quantity: 1 }, { productId: 'aceite', quantity: 3 }]]]));
  assert.deepEqual([...units], [['filtro', 4], ['aceite', 6]]);
  assert.equal(last.get('aceite'), at('2026-12-20'));
});

test('la hora no se parte en dos renglones', () => {
  assert.equal(hourWords(Date.parse('2026-12-26T03:32:00Z')), '10:32\u00a0p.\u00a0m.');
  assert.equal(hourWords(Date.parse('2026-12-26T14:05:00Z')), '9:05\u00a0a.\u00a0m.');
});
