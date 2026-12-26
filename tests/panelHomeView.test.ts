import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { dayWords, lastMonths, momentWords, spanWords } from '../src/lib/panel/period';
import type { HomePanel } from '../src/lib/panel/home';
import type { Questions } from '../src/app/admin/HomeView';

Object.assign(globalThis, { React });
const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
const now = Date.parse('2026-12-25T15:00:00Z');
const task = { id: 'ship', count: 2, title: '2 pedidos de la página por despachar', detail: 'El más antiguo es de Camila Rojas.', action: 'Despachar', href: '/admin/orders?ver=despachar', urgent: true };
const sales: NonNullable<HomePanel['sales']> = {
  month: { name: 'diciembre', previousName: 'noviembre', now: { count: 5, value: 573_400 }, before: { count: 1, value: 80_000 }, web: { count: 1, value: 30_000 }, meli: { count: 4, value: 543_400 } },
  months: lastMonths(2, now).map((slice, index) => ({ ...slice, web: { count: index, value: index * 30_000 }, meli: { count: 4 * index, value: index * 543_400 } })),
  latest: [{ channel: 'meli', id: '9', time: now, value: 112_400, name: 'Filtro de aceite', more: 1 }, { channel: 'web', id: '3', time: now - 86_400_000, value: 30_000, name: 'Pastillas de freno', more: 0 }],
};
const panel: HomePanel = { tasks: [task], catalogue: { parts: 137, withoutCost: 92, withoutBrand: 63, unpublished: 31 }, sales };

const view = async (more: Partial<HomePanel> = {}, questions: Questions = { total: 0 }) => {
  const { default: HomeView } = await import('../src/app/admin/HomeView');
  return renderToString(React.createElement(AppRouterContext.Provider, { value: router as never }, React.createElement(HomeView, { panel: { ...panel, ...more }, questions, now }))).replace(/<!-- -->/g, '').replace(/\u00a0/g, ' ');
};

test('cada tarea dice cuántas son, qué pasa y abre la pantalla donde se hace', async () => {
  const html = await view();
  assert.match(html, /<a [^>]*href="\/admin\/orders\?ver=despachar"[^>]*>.*?data-urgent="true"[^>]*>2<.*?pedidos de la página por despachar.*?Camila Rojas.*?Despachar/);
  assert.doesNotMatch(html, /Todo al día/);
});

test('una pregunta sin responder en Mercado Libre va de primera, con lo que preguntaron', async () => {
  const html = await view({}, { total: 3, first: '¿Le sirve a la Discover 125?' });
  assert.ok(html.indexOf('preguntas sin responder en Mercado Libre') < html.indexOf('pedidos de la página por despachar'));
  assert.match(html, /href="\/admin\/meli\?ver=atencion"/);
  assert.match(html, /¿Le sirve a la Discover 125\?/);
});

test('«Todo al día» solo cuando ya se sabe que tampoco hay preguntas', async () => {
  assert.match(await view({ tasks: [] }), /Todo al día/);
  assert.doesNotMatch(await view({ tasks: [] }, 'asking'), /Todo al día/);
  const failed = await view({ tasks: [] }, 'failed');
  assert.doesNotMatch(failed, /Todo al día/);
  assert.match(failed, /No se pudo consultar/);
});

test('el mes se compara con palabras y sin porcentajes', async () => {
  const html = await view();
  assert.match(html, /A esta altura de noviembre ibas en \$ 80\.000, con 1 venta\./);
  assert.doesNotMatch(html.replace(/<[^>]*>/g, ' '), /\d ?%/);
  assert.match(await view({ sales: { ...sales, month: { ...sales.month, before: { count: 0, value: 0 } } } }), /A esta altura de noviembre no habías vendido/);
});

test('las últimas ventas dicen por dónde y cuándo', async () => {
  const html = await view();
  assert.match(html, /Filtro de aceite y 1 más.*?\$ 112\.400.*?Mercado Libre, hoy/);
  assert.match(html, /href="\/admin\/orders\?pedido=3".*?Pastillas de freno.*?Página, ayer/);
});

test('lo que falta del catálogo abre esos repuestos, y desaparece al completarlo', async () => {
  const html = await view();
  assert.match(html, /href="\/admin\/products\?ver=sin-costo".*?92 repuestos sin costo de compra/);
  assert.match(html, /href="\/admin\/products\?ver=sin-marca".*?63 repuestos sin marca/);
  assert.match(html, /href="\/admin\/meli\?ver=corregir".*?31 repuestos sin publicar en Mercado Libre/);
  assert.doesNotMatch(await view({ catalogue: { parts: 137, withoutCost: 0, withoutBrand: 0, unpublished: 0 } }), /Completa tu catálogo/);
});

test('quien vende no ve plata ni Mercado Libre', async () => {
  const html = await view({ sales: undefined, catalogue: { parts: 137, withoutCost: 92, withoutBrand: 63 } }, { total: 0 });
  assert.doesNotMatch(html, /Mercado Libre|\$/);
});

test('un día se dice como se habla', () => {
  assert.deepEqual([now, now - 86_400_000, now - 10 * 86_400_000].map((time) => dayWords(time, now)), ['hoy', 'ayer', '15 de diciembre']);
  // 11 at night in Bogotá is already the next day in London.
  assert.equal(dayWords(Date.parse('2026-12-25T04:00:00Z'), now), 'ayer');
  // The year is said only when it is another one.
  assert.equal(dayWords(Date.parse('2025-12-15T17:00:00Z'), now), '15 de diciembre de 2025');
});

test('un momento se dice con su hora y en una frase', () => {
  const said = (moment: string) => momentWords(Date.parse(moment), now).replace(/\u00a0/g, ' ');
  assert.equal(said('2026-12-25T14:05:00Z'), 'hoy a las 9:05 a. m.');
  assert.equal(said('2026-12-26T05:07:00Z'), 'mañana a las 12:07 a. m.');
  assert.equal(said('2026-12-20T18:30:00Z'), 'el 20 de diciembre a la 1:30 p. m.');
  assert.equal(said('2027-01-05T10:06:00Z'), 'el 5 de enero de 2027 a las 5:06 a. m.');
});

test('unos días se dicen con su comienzo y su final', () => {
  const day = (text: string) => Date.parse(`${text}T17:00:00Z`);
  assert.equal(spanWords(day('2026-11-26'), day('2026-12-25')), 'del 26 de noviembre al 25 de diciembre');
  assert.equal(spanWords(day('2026-12-19'), day('2026-12-25')), 'del 19 al 25 de diciembre');
  assert.equal(spanWords(day('2026-12-25'), day('2026-12-25')), 'el 25 de diciembre');
});
