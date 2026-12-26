import test from 'node:test';
import assert from 'node:assert/strict';
import { partViews, searchDemand, searchesMade } from '../src/lib/panel/demand';
import { stillParts, stockValue, toBuy, type StockPart } from '../src/lib/panel/stock';

const minute = 60_000, start = Date.parse('2026-12-12T15:00:00Z');
const typed = (query: string, after = 0) => ({ query, createdAt: new Date(start + after) });
const part = (id: string, more: Partial<StockPart> = {}): StockPart => ({ id, name: `REPUESTO ${id.toUpperCase()}`, stock: 2, price: 50_000, cost: 30_000, brand: 'Bajaj', createdAt: new Date('2026-05-01'), ...more });

test('lo que alguien va escribiendo es una sola búsqueda: la última', () => {
  const made = searchesMade([typed('neumático 3'), typed('neumático 30', 4_000), typed('neumático 300x17', 9_000), typed('ns', 20_000), typed('Neumatico', 10 * minute)]);
  assert.deepEqual(made.map(({ query }) => query), ['neumático 300x17', 'Neumatico']);
});

test('una palabra distinta poco después es otra búsqueda', () => {
  assert.deepEqual(searchesMade([typed('pulsar 180 fi'), typed('bajaj', 5_000)]).map(({ query }) => query), ['pulsar 180 fi', 'bajaj']);
});

test('las búsquedas se responden con el buscador de hoy: no lo tienes, está agotado o lo encuentran', () => {
  const parts = [part('a', { name: 'KIT DE ARRASTRE NS200', stock: 0 }), part('b', { name: 'FILTRO DE ACEITE PULSAR', stock: 3 })];
  const demand = searchDemand(searchesMade([
    typed('kit de arrastre'), typed('kit arrastre', 60 * minute), typed('llantas para tvs sport 100', 90 * minute), typed('filtro de aceite', 120 * minute), typed('filtro honda', 150 * minute),
  ]), parts);
  assert.equal(demand.total, 5);
  assert.deepEqual(demand.missing.map(({ query, times }) => [query, times]), [['filtro honda', 1], ['llantas para tvs sport 100', 1]]);
  assert.deepEqual(demand.soldOut.map(({ query, times, id }) => [query, times, id]), [['kit arrastre', 2, 'a']]);
  assert.deepEqual(demand.found.map(({ query }) => query), ['filtro de aceite']);
});

test('las visitas de una ficha se cuentan por repuesto', () => {
  const views = partViews([{ path: '/products/a', count: 12 }, { path: '/combos/uno', count: 9 }, { path: '/products/b', count: 1 }]);
  assert.deepEqual([...views], [['a', 12], ['b', 1]]);
});

test('para comprar: lo agotado que piden y lo que ya no alcanza para otro período igual', () => {
  const parts = [part('agotado-visto', { stock: 0 }), part('agotado-vendido', { stock: 0 }), part('agotado-sin-interes', { stock: 0 }), part('queda-poco', { stock: 1 }), part('alcanza', { stock: 9 })];
  const list = toBuy(parts, new Map([['agotado-vendido', 2], ['queda-poco', 1], ['alcanza', 3]]), new Map([['agotado-visto', 14], ['queda-poco', 30]]));
  assert.deepEqual(list.map(({ id, sold, views, stock }) => [id, sold, views, stock]), [['agotado-vendido', 2, 0, 0], ['queda-poco', 1, 30, 1], ['agotado-visto', 0, 14, 0]]);
});

test('la plata quieta es de lo que lleva más de tres meses sin venderse', () => {
  const now = Date.parse('2026-12-25T15:00:00Z');
  const parts = [part('viejo', { stock: 4 }), part('caro', { stock: 1, price: 800_000, cost: null }), part('nuevo', { createdAt: new Date('2026-12-01') }), part('vendido'), part('agotado', { stock: 0 })];
  const still = stillParts(parts, new Map([['vendido', now - 5 * 86_400_000]]), new Map([['caro', 25]]), now - 90 * 86_400_000);
  assert.deepEqual(still.map(({ id, money, views }) => [id, money, views]), [['caro', 800_000, 25], ['viejo', 120_000, 0]]);
});

test('el valor de la bodega dice cuánto se conoce a costo', () => {
  assert.deepEqual(stockValue([part('a', { stock: 2 }), part('b', { stock: 3, cost: null, brand: null }), part('c', { stock: 0, brand: '  ' })]),
    { parts: 3, units: 5, atPrice: 250_000, atCost: 60_000, costed: 2, soldOut: 1, withoutCost: 1, withoutBrand: 2 });
});
