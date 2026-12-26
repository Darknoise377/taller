import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import Footer from '../src/components/Footer';
import SeasonalGlobalTheme from '../src/components/SeasonalGlobalTheme';
import { DEFAULT_SEASONAL_CAMPAIGN, DEFAULT_SHIPPING_CONFIG } from '../src/config/shippingRates';
import { ShippingConfigProvider } from '../src/hooks/useShippingConfig';
import { StoreMenuProvider } from '../src/hooks/useStoreMenu';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

const menu = { categories: ['frenos', 'aceites_lubricantes'] as const, models: [{ slug: 'pulsar-ns200', name: 'Pulsar NS200', count: 58 }, { slug: 'boxer', name: 'Boxer', count: 15 }] };

/** The end of a page, as the server writes it on a day of the campaign or outside it. */
const draw = ({ address = '/', christmas = false } = {}) => {
  const season = { today: '2026-12-25', children: createElement(Footer) };
  const store = { initial: { ...DEFAULT_SHIPPING_CONFIG, seasonalCampaign: { ...DEFAULT_SEASONAL_CAMPAIGN, enabled: christmas } }, children: createElement(StoreMenuProvider, { value: menu }, createElement(SeasonalGlobalTheme, season)) };
  return renderToString(createElement(PathnameContext.Provider, { value: address }, createElement(ShippingConfigProvider, store)));
};
const text = (html: string) => html.replace(/<script[^]*?<\/script>/g, '').replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const links = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map(([, href]) => href);

test('el pie dice dónde está la tienda, cuándo abre y cómo hablarle', () => {
  const html = draw();
  for (const fact of ['Calle 27 #14-29', 'La Ceja, Antioquia', 'Lunes a sábado', '301 527 1104', 'motoservicioar@gmail.com']) assert.ok(text(html).includes(fact), fact);
  for (const start of ['tel:+573015271104', 'https://wa.me/573015271104', 'mailto:', 'https://www.google.com/maps']) assert.ok(links(html).some((href) => href.startsWith(start)), start);
});

test('todos sus enlaces llevan a páginas que existen', () => {
  const inside = links(draw()).filter((href) => href.startsWith('/'));
  const page = (path: string) => existsSync(`src/app${path === '/' ? '' : path}/page.tsx`);
  assert.deepEqual(inside.filter((path) => /^\/(repuestos|products\/category)\//.test(path)), ['/repuestos/pulsar-ns200', '/repuestos/boxer', '/products/category/frenos', '/products/category/aceites_lubricantes']);
  assert.deepEqual(inside.filter((path) => !/^\/(repuestos|products\/category)\//.test(path) && !page(path)), []);
  for (const path of ['/devoluciones', '/seguimiento', '/terms', '/privacy']) assert.ok(inside.includes(path), path);
});

// Ley 1480 de 2011, artículo 50.
test('enlaza a la autoridad que protege al consumidor', () => {
  assert.match(draw(), /<a[^>]*href="https:\/\/www\.sic\.gov\.co\/?"[^>]*>[^<]*Superintendencia de Industria y Comercio/);
});

test('solo habla de Navidad en Navidad, y entonces deja quitar la decoración', () => {
  assert.doesNotMatch(text(draw()), /navid/i);
  assert.match(draw({ christmas: true }), /<button[^>]*>Quitar la decoración de Navidad/);
  assert.doesNotMatch(text(draw()), /garantizad|todas las marcas/i);
});

test('al pagar no hay pie', () => {
  assert.doesNotMatch(draw({ address: '/checkout' }), /<footer/);
});
