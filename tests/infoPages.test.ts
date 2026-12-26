import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { StoreMenuProvider } from '../src/hooks/useStoreMenu';
import * as About from '../src/app/about/page';
import * as Contact from '../src/app/contact/page';
import NotFound from '../src/app/not-found';
import * as Privacy from '../src/app/privacy/page';
import * as Returns from '../src/app/devoluciones/page';
import * as Terms from '../src/app/terms/page';
import * as Workshop from '../src/app/taller/page';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });

const pages = { '/about': About, '/contact': Contact, '/devoluciones': Returns, '/privacy': Privacy, '/taller': Workshop, '/terms': Terms };
const draw = ({ default: Page }: { default: React.FC }) => renderToString(React.createElement(Page));
const text = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('cada página de ayuda tiene un título, su dirección para Google y una sola zona principal', () => {
  for (const [path, page] of Object.entries(pages)) {
    const html = draw(page);
    assert.equal(html.match(/<h1/g)?.length, 1, path);
    // The store already wraps every page in its own <main>.
    assert.doesNotMatch(html, /<main/, path);
    assert.equal(page.metadata.alternates?.canonical, path);
    assert.ok(page.metadata.title && page.metadata.description, path);
  }
});

// Ley 1480 de 2011 (artículos 8, 11, 47 y 51) y Ley 2439 de 2024 (artículos 3 y 5).
test('la página de devoluciones dice los plazos de la ley y cómo pedirla', () => {
  const html = draw(Returns), said = text(html);
  assert.match(said, /5 días hábiles/);
  assert.match(said, /15 días calendario/);
  assert.match(said, /un año/);
  assert.match(html, /href="https:\/\/wa\.me\/573015271104\?text=[^"]*devolver/);
  assert.match(html, /href="mailto:motoservicioar@gmail\.com/);
  assert.match(html, /href="https:\/\/www\.sic\.gov\.co/);
});

test('los términos llevan a la página de devoluciones, y Google la encuentra', async () => {
  Object.assign(globalThis, { prisma: new Proxy({}, { get: () => ({ findMany: async () => [] }) }) });
  const { default: sitemap } = await import('../src/app/sitemap');
  assert.match(draw(Terms), /href="\/devoluciones"/);
  assert.ok((await sitemap()).some(({ url }) => new URL(url).pathname === '/devoluciones'));
});

test('Google recibe el mismo plazo de devolución que dice la página', async () => {
  const { organizationJsonLd } = await import('../src/lib/seo/organization');
  const policy = organizationJsonLd.hasMerchantReturnPolicy;
  assert.deepEqual([policy.applicableCountry, policy.returnPolicyCategory, policy.merchantReturnDays], ['CO', 'https://schema.org/MerchantReturnFiniteReturnWindow', 5]);
  assert.equal(new URL(policy.merchantReturnLink).pathname, '/devoluciones');
});

// Google and old messages keep the address of parts that are no longer there: whoever arrives still needs a part.
test('una dirección que ya no existe lleva a los repuestos de cada moto', () => {
  const menu = { categories: ['frenos'] as const, models: [{ slug: 'pulsar-ns200', name: 'Pulsar NS200', count: 58 }] };
  const html = renderToString(React.createElement(StoreMenuProvider, { value: menu }, React.createElement(NotFound)));
  for (const path of ['/repuestos/pulsar-ns200', '/products/category/frenos', '/products']) assert.ok(html.includes(`href="${path}"`), path);
  assert.match(html, /href="https:\/\/wa\.me\/573015271104/);
  assert.equal(html.match(/<h1/g)?.length, 1);
});
