import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { periodOf } from '../src/lib/panel/period';
import { bySlice, totals, type PanelSale } from '../src/lib/panel/sales';
import type { Statistics } from '../src/lib/panel/statistics';
import type { Part } from '../src/app/admin/analytics/StatisticsView';

Object.assign(globalThis, { React });
const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
const now = Date.parse('2026-12-25T15:00:00Z'), period = periodOf(90, now);
const sale = (more: Partial<PanelSale>): PanelSale => ({ channel: 'meli', id: '1', time: now, value: 100_000, charges: 20_000, cost: 50_000, lines: [{ kind: 'product', id: 'kit', name: 'Kit', units: 1, value: 100_000 }], ...more });
const line = { kind: 'product' as const, id: 'kit', name: 'Kit de arrastre', units: 3, value: 300_000, web: 1, meli: 2, stock: 1 };

const stats = (more: { sales?: Partial<Statistics['sales']>; demand?: Partial<Statistics['demand']>; assistant?: Partial<Statistics['assistant']> } = {}): Statistics => {
  const sales = [sale({}), sale({ id: '2', charges: null }), sale({ id: '3', channel: 'web', charges: null, cost: null, value: 40_000 })];
  return {
    period,
    sales: { now: totals(sales), before: totals([sale({})]), web: totals(sales.slice(2)), meli: totals(sales.slice(0, 2)), slices: bySlice(sales, period.slices), pending: { count: 1, value: 30_000 }, best: [line], withoutCost: [line], ...more.sales },
    demand: {
      opened: { now: 625, before: 243 }, searches: { now: 32, before: 33 },
      missing: { count: 14, times: 20, rows: [{ query: 'neumático 300x17', times: 2, last: now }, { query: 'kre 30', times: 1, last: now, id: 'x', name: 'Filtro parecido' }] },
      soldOut: { count: 1, times: 3, rows: [{ query: 'cubierta sillín', times: 3, last: now, id: 'sillin', name: 'Cubierta sillín NS 200' }] }, found: { count: 0, times: 0, rows: [] },
      viewed: [{ id: 'manubrio', name: 'Manubrio NS 400', views: 35, sold: 0, stock: 1 }],
      steps: { since: now - 3 * 86_400_000, visits: 64, parts: 41, carts: 9, checkouts: 4, contacts: 11, paid: 1 },
      ...more.demand,
    },
    stock: {
      value: { parts: 137, units: 801, atPrice: 55_258_100, atCost: 5_624_023, costed: 45, soldOut: 4, withoutCost: 92, withoutBrand: 63 },
      buy: { count: 5, rows: [{ id: 'kit', name: 'Kit de arrastre', stock: 1, sold: 2, views: 4 }, { id: 'sillin', name: 'Cubierta sillín', stock: 0, sold: 0, views: 29 }] },
      still: { count: 82, money: 37_621_331, rows: [{ id: 'correa', name: 'Correa Agility', stock: 9, money: 1_602_000, views: 1 }] },
    },
    assistant: { now: 7, before: 0, channels: { whatsapp: 3, messenger: 0, web: 4 }, orders: 1, latest: [{ id: 7, channel: 'whatsapp', time: now, text: '¿Tienen bandas?' }], ...more.assistant },
  };
};
const view = async (part: Part, data = stats()) => {
  const { default: StatisticsView } = await import('../src/app/admin/analytics/StatisticsView');
  return renderToString(React.createElement(AppRouterContext.Provider, { value: router as never }, React.createElement(StatisticsView, { data, part, now }))).replace(/<!-- -->/g, '').replace(/\u00a0/g, ' ');
};
const text = (html: string) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

test('ventas: cuánto, contra qué se compara y cuánto dejan los dos canales', async () => {
  const page = text(await view('ventas'));
  assert.match(page, /Vendiste \$ 240\.000 En los 90 días anteriores: \$ 100\.000 con 1 venta/);
  assert.match(page, /Esperan pago \$ 30\.000/);
  // Of the two sales of Mercado Libre, only one has its charges.
  assert.match(page, /Mercado Libre 2 ventas Vendido \$ 200\.000 Descontó \$ 20\.000 Te quedó \$ 80\.000 Falta el descuento de 1 venta/);
});

test('la ganancia dice sobre cuántas ventas se calculó y qué falta para saber el resto', async () => {
  const page = text(await view('ventas'));
  assert.match(page, /\$ 30\.000 en 1 de 3 ventas/);
  assert.match(page, /comisión de Wompi/);
  assert.match(page, /Kit de arrastre/);
  assert.match(await view('ventas'), /href="\/admin\/products\?edit=kit"/);
  assert.match(text(await view('ventas', stats({ sales: { now: totals([sale({ cost: null })]) } }))), /Aún no se puede saber cuánto ganaste/);
});

test('demanda: lo que buscaron y no hay, sin confundirlo con lo agotado', async () => {
  const page = text(await view('demanda'));
  assert.match(page, /No lo encontraron.*?neumático 300x17 2 veces/);
  assert.match(page, /Lo tienes agotado.*?cubierta sillín 3 veces/);
  assert.match(page, /y 12 más/);
});

test('demanda: los pasos de la compra van en orden y dicen desde cuándo', async () => {
  const page = text(await view('demanda'));
  assert.match(page, /Entraron a la tienda 64.*?Abrieron un repuesto o combo 41.*?Agregaron al carrito 9.*?Empezaron a pagar 4.*?Compraron 1/);
  assert.match(page, /desde el 22 de diciembre/);
  assert.match(page, /En 11 visitas abrieron WhatsApp/);
  const none = text(await view('demanda', stats({ demand: { steps: null } })));
  assert.match(none, /Todavía no hay visitas contadas Aparecen aquí a medida que entran personas a la tienda\. No se guarda quién es cada una\./);
  assert.doesNotMatch(none, /publique|versión/, 'quien lo lee ya la tiene publicada');
});

test('inventario: qué comprar, qué está quieto y cuánta plata es', async () => {
  const page = text(await view('inventario'));
  assert.match(page, /\$ 55\.258\.100/);
  assert.match(page, /Kit de arrastre.*?Queda 1.*?2 vendidos/);
  assert.match(page, /Cubierta sillín.*?Agotado.*?29 vistas/);
  assert.match(page, /82 repuestos sin vender en 90 días/);
  assert.match(page, /Correa Agility \$ 1\.602\.000 9 unidades/);
});

test('asistente: por dónde escriben, qué preguntan y dónde leerlo completo', async () => {
  const html = await view('asistente'), page = text(html);
  assert.match(page, /7 conversaciones.*?WhatsApp 3.*?Tienda 4/i);
  assert.match(page, /¿Tienen bandas\?/);
  assert.match(html, /href="\/admin\/chat-analytics"/);
  assert.match(text(await view('asistente', stats({ assistant: { now: 0, before: 0, latest: [] } }))), /Nadie le ha escrito/);
});
