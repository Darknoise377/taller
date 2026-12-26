import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext, type AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { PathnameContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import AnnouncementBar from '../src/components/AnnouncementBar';
import ChatWidget from '../src/components/ChatWidget';
import { HelpOptions } from '../src/components/HelpMenu';
import Navbar from '../src/components/Navbar';
import PartsMenu from '../src/components/PartsMenu';
import { CONTACT } from '../src/lib/store/contact';
import { DEFAULT_SHIPPING_CONFIG } from '../src/config/shippingRates';
import { CartProvider } from '../src/context/CartContext';
import { CustomerAuthProvider } from '../src/context/CustomerAuthContext';
import { ShippingConfigProvider } from '../src/hooks/useShippingConfig';
import { StoreMenuProvider } from '../src/hooks/useStoreMenu';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });
const { createElement } = React;

const menu = { categories: ['frenos', 'aceites_lubricantes'] as const, models: [{ slug: 'pulsar-ns200', name: 'Pulsar NS200', count: 58 }, { slug: 'boxer', name: 'Boxer', count: 1 }] };
const shipping = { ...DEFAULT_SHIPPING_CONFIG, freeShippingThreshold: 70_000 };

/** What the server writes around every page of the store, for an address. */
const draw = (address: string, element: React.ReactElement, settings = shipping) => {
  const customer = { initialUser: null, children: createElement(CartProvider, null, element) };
  const store = { initial: settings, children: createElement(StoreMenuProvider, { value: menu }, createElement(CustomerAuthProvider, customer)) };
  return renderToString(createElement(AppRouterContext.Provider, { value: {} as AppRouterInstance },
    createElement(PathnameContext.Provider, { value: address }, createElement(ShippingConfigProvider, store))));
};
const text = (html: string) => html.replace(/<!-- -->/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const links = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map(([, href]) => href);

// There was a search box only in the home page and in the catalogue, and most visits are to the page of a part.
test('el buscador está arriba en todas las páginas, y busca aunque el código no haya llegado', () => {
  for (const address of ['/', '/products/filtro', '/taller', '/combos']) {
    const forms = [...draw(address, createElement(Navbar)).matchAll(/<form[^>]*role="search"[\s\S]*?<\/form>/g)].map(String);
    assert.equal(forms.length, 1, address);
    assert.match(forms[0], /<form[^>]*action="\/products"/, address);
    assert.match(forms[0], /<input[^>]*name="q"/, address);
  }
  assert.equal(draw('/checkout', createElement(Navbar)), '', 'al pagar no hay distracciones');
});

test('en el teléfono quedan al pulgar los repuestos, WhatsApp, la cuenta y el carrito', () => {
  const [bar] = draw('/', createElement(Navbar)).match(/<nav[^>]*fixed[\s\S]*?<\/nav>/)!;
  assert.equal(text(bar), 'Inicio Repuestos WhatsApp Cuenta Carrito');
});

// On a phone the round WhatsApp button covered «Comprar» of the right column, and on a computer there were four things floating.
test('nada flota sobre los botones de compra en el teléfono', () => {
  const html = draw('/products/filtro', createElement(React.Fragment, null, createElement(AnnouncementBar), createElement(Navbar), createElement(ChatWidget)));
  const floating = [...html.matchAll(/<(\w+)[^>]*class="([^"]*)"/g)].filter(([, , classes]) => classes.split(' ').includes('fixed')).map(([, tag]) => tag);
  assert.deepEqual(floating, ['nav'], 'solo la barra de abajo');
});

test('el aviso de arriba dice el envío gratis que está guardado, sin promesas de más', () => {
  const said = text(draw('/', createElement(AnnouncementBar)));
  assert.match(said, /gratis desde \$ ?70\.000/i);
  assert.doesNotMatch(said, /100%|mismo día|10\+ años/);
  assert.match(text(draw('/', createElement(AnnouncementBar), { ...shipping, freeShippingAll: true })), /Envío gratis a toda Colombia/);
  assert.equal(draw('/checkout', createElement(AnnouncementBar)), '');
});

test('el menú de repuestos lleva a las motos y a los tipos que hay, y a ninguno vacío', () => {
  const html = draw('/', createElement(PartsMenu, { onPick: () => {} }));
  assert.deepEqual(links(html), ['/repuestos/pulsar-ns200', '/repuestos/boxer', '/products/category/frenos', '/products/category/aceites_lubricantes', '/products']);
  assert.match(text(html), /Pulsar NS200 58 repuestos Boxer 1 repuesto /);
});

test('la ayuda ofrece WhatsApp, el teléfono y el asesor, con el horario del almacén', () => {
  const html = draw('/', createElement(HelpOptions, { onPick: () => {} }));
  assert.ok(links(html).some((href) => href.startsWith('https://wa.me/573015271104')));
  assert.ok(links(html).includes('tel:+573015271104'));
  assert.ok(text(html).includes(CONTACT.hours));
  assert.match(html, /<button[^>]*>(?:(?!<\/button>)[\s\S])*Mecha/);
});
