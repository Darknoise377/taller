import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CorrectionRow, LinkItem, sectionMatches } from '../src/app/admin/meli/components/MeliCorrectionRow';
import SectionForm from '../src/app/admin/meli/components/SectionForm';
import type { ListingRow } from '../src/app/admin/meli/types';
import type { Correction, LinkRow } from '../src/lib/meli/correctionModel';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });

const nothing = () => {};
const act = { pick:nothing, choose:nothing, write:nothing, again:nothing, open:nothing, edit:nothing, assign:nothing };
const base: Correction = { key:'product:a', name:'BALANCÍN DE ESCAPE NS200', itemId:'MCO501', permalink:'https://articulo.mercadolibre.com.co/MCO501', status:'Activa', sold:3,
  from:'Motor > Otros', target:{ id:'MCO388600', sure:true }, needs:[{ id:'BRAND', name:'Marca', value:'Bajaj' }, { id:'PART_NUMBER', name:'Número de pieza', value:'JL1111AA' }] };
const draw = (more: Partial<React.ComponentProps<typeof CorrectionRow>> = {}) =>
  renderToStaticMarkup(React.createElement(CorrectionRow, { id:'wrong product:a', base, picked:true, act, ...more })).replace(/&gt;/g, '>');
const box = (html: string) => html.match(/<input[^>]*type="checkbox"[^>]*>/)?.[0] ?? '';
const fields = (html: string) => [...html.matchAll(/class="fx-need"><span>([^<]*)/g)].map(m => m[1]);

test('una fila completa muestra de dónde sale, a dónde va y los datos que se envían', () => {
  const html = draw();
  for (const text of ['Balancín de escape NS200', 'Motor > Otros', 'Motor > Tapas de Cilindros > Balancines', 'Marca: Bajaj, Número de pieza: JL1111AA', '3 ventas'])
    assert.ok(html.includes(text), text);
  assert.match(html, /href="https:\/\/articulo[^"]*MCO501"/);
  assert.match(box(html), /checked/);
  assert.doesNotMatch(box(html), /disabled/);
  assert.deepEqual(fields(html), []);
  assert.doesNotMatch(html, /Por confirmar/);
});

test('solo pide lo que falta, y hasta entonces no se puede marcar', () => {
  const needs = [...base.needs!, { id:'MODEL', name:'Modelo', value:'', hint:'Escribe el modelo de la pieza.' }];
  const html = draw({ base:{ ...base, needs } });
  assert.deepEqual(fields(html), ['Modelo']);
  assert.match(html, /ant-input-status-warning/, 'se distingue lo que falta');
  assert.match(html, /Escribe el modelo de la pieza/);
  assert.match(box(html), /disabled/);
  assert.doesNotMatch(box(html), /checked/, 'lo que no está listo no se envía aunque se haya marcado antes');
  // The field stays while the person writes in it.
  const written = draw({ base:{ ...base, needs }, edit:{ values:{ MODEL:'NS200' } } });
  assert.deepEqual(fields(written), ['Modelo']);
  assert.doesNotMatch(box(written), /disabled/);
});

test('un producto sin publicar muestra a qué precio saldría', () => {
  const missing = { ...base, itemId:null, permalink:null, status:null, sold:0, from:undefined, offer:{ price:48500, estimate:79900, stock:4 } };
  const html = draw({ base:missing, publishing:true }).replace(/\s/g, ' ');
  assert.match(html, /Tienda \$ ?48\.500, Mercado Libre cerca de \$ ?79\.900, 4 unidades/);
  assert.match(html, /Editar producto/, 'el precio, los datos y las fotos se corrigen en la tienda');
  assert.doesNotMatch(html, /<small><\/small>/);
  assert.doesNotMatch(draw({ base:{ ...missing, key:'combo:k' }, publishing:true }), /Editar producto/);
  // Until the settings are complete there is no price to announce.
  assert.match(draw({ base:{ ...missing, offer:{ price:48500, stock:1 } }, publishing:true }).replace(/\s/g, ' '), /Tienda \$ ?48\.500, 1 unidad</);
});

test('dice qué falta decidir', () => {
  assert.match(draw({ base:{ ...base, target:{ id:'MCO388600', sure:false } } }), /Por confirmar/);
  const blocked = draw({ base:{ ...base, problem:'Falta al menos una foto en la tienda.' } });
  assert.match(blocked, /Falta al menos una foto/);
  assert.match(box(blocked), /disabled/);
  // A section proposed by MeLi is not in the store's own list.
  assert.match(draw({ base:{ ...base, target:{ id:'MCO429999', sure:false, name:'Llantas para Motos' } } }), /Llantas para Motos/);
  const target = { id:'MCO169849', sure:true };
  assert.match(draw({ edit:{ target } }), /Consultando/);
  assert.match(draw({ edit:{ target, needs:null, error:'Se alcanzó el límite de consultas.' } }), /límite de consultas/);
});

test('una publicación retenida explica el motivo y qué pide MeLi', () => {
  const html = draw({ base:{ ...base, target:null, needs:null, review:{ stage:'Oculta hasta que la corrijas', reason:'La foto tiene texto.', remedy:'Sube una foto sin texto.' } } });
  for (const text of ['Oculta hasta que la corrijas', 'La foto tiene texto.', 'Sube una foto sin texto.', 'Abrir ficha']) assert.ok(html.includes(text), text);
  assert.equal(box(html), '', 'sin otra sección elegida no hay nada que enviar');
});

test('después de enviar muestra la respuesta y solo ofrece publicar de nuevo cuando sirve', () => {
  const refused = { state:'refused' as const, text:'La publicación ya tiene ventas.' };
  assert.match(draw({ outcome:refused }), /ya tiene ventas/);
  assert.doesNotMatch(draw({ outcome:refused }), /Publicar de nuevo/);
  assert.match(draw({ outcome:{ ...refused, again:true } }), /Publicar de nuevo/);
  assert.match(draw({ outcome:{ ...refused, again:true }, held:true }), /<button[^>]*disabled[^>]*>(?:<[^>]*>)*Publicar de nuevo/, 'faltan ajustes');
  const done = draw({ outcome:{ state:'done', text:'Sección corregida.' }, picked:false });
  assert.match(done, /Sección corregida/);
  assert.match(box(done), /disabled/);
});

test('un vínculo dice a qué producto pasa, o deja elegirlo', () => {
  const [a, b] = [{ id:'product:a', name:'BOMBA NS150', sku:'JL1', itemId:'MCO1' }, { id:'product:b', name:'FILTRO NS150', sku:'JF2', itemId:'MCO2' }];
  const row: LinkRow = { itemId:'MCO1', name:'Filtro de aceite', status:'Activa', kind:'crossed', sure:true, linkedTo:a, product:b };
  const show = (more: Partial<React.ComponentProps<typeof LinkItem>> = {}) => renderToStaticMarkup(React.createElement(LinkItem, { id:'links MCO1', row, free:[], picked:true, act, ...more }));
  const html = show();
  for (const text of ['Filtro de aceite', 'Hoy descuenta las unidades de Bomba NS150', 'Filtro NS150, JF2', 'MCO2']) assert.ok(html.includes(text), text);
  assert.match(box(html), /checked/);
  assert.match(box(show({ row:{ ...row, product:undefined } })), /disabled/);
});

test('la ventana de una publicación propone su sección y espera los datos que pide', () => {
  const listing: ListingRow = { productId:'a', productName:'BALANCÍN DE ESCAPE NS200', meliItemId:'MCO501', meliCategoryId:'MCO169849', meliCategoryName:'Otros', meliCategoryPath:'Motor > Otros',
    basePrice:40000, meliPrice:50000, meliExport:true, stock:5, syncState:'synced', resyncReasons:[],
    categoryAudit:{ status:'mismatch', label:'Sección equivocada', reason:'Debe ir en «Balancines».', needsCorrection:true, targetId:'MCO388600', sure:true } };
  const show = (more: Partial<ListingRow> = {}) => renderToStaticMarkup(React.createElement(SectionForm, { listing:{ ...listing, ...more }, changed:nothing, close:nothing })).replace(/&gt;/g, '>');
  const html = show();
  for (const text of ['Balancín de escape NS200', 'Hoy en Motor > Otros', 'Debe ir en «Balancines».', 'Motor > Tapas de Cilindros > Balancines', 'Consultando']) assert.ok(html.includes(text), text);
  assert.match(html, /<button[^>]*disabled[^>]*>(?:<[^>]*>)*Mover a esta sección/);
  // One in its section has no proposal, but another section can be chosen.
  const right = show({ categoryAudit:{ status:'correct', label:'Correcta', reason:'La sección corresponde a la pieza.', needsCorrection:false } });
  for (const text of ['La sección corresponde a la pieza.', 'Elegir sección']) assert.ok(right.includes(text), text);
});

test('busca una sección sin importar las tildes ni el orden', () => {
  assert.ok(sectionMatches('balancines tapas', 'Motor > Tapas de Cilindros > Balancines'));
  assert.ok(sectionMatches('CIGUENAL', 'Motor > Rodamientos de Cigüeñal'));
  assert.ok(!sectionMatches('freno', 'Motor > Tapas de Cilindros > Balancines'));
});
