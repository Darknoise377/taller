import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { DEFAULT_SEASONAL_CAMPAIGN, DEFAULT_SHIPPING_CONFIG, type SeasonalCampaignConfig, type ShippingConfig } from '../src/config/shippingRates';
import { campaignState, readShipping, withoutRepeated } from '../src/lib/panel/shipping';

Object.assign(globalThis, { React });
const campaign = (more: Partial<SeasonalCampaignConfig> = {}): SeasonalCampaignConfig => ({ ...DEFAULT_SEASONAL_CAMPAIGN, ...more });
const config = (more: Partial<ShippingConfig> = {}): ShippingConfig => ({ ...DEFAULT_SHIPPING_CONFIG, freeShippingThreshold: 70_000, ...more });

test('se sabe si la campaña se está viendo en la tienda', () => {
  const state = (more: Partial<SeasonalCampaignConfig>, today = '2026-12-25') => campaignState(campaign(more), today).label;
  assert.equal(state({}), 'Se ve en la tienda hasta el 6 de enero');
  assert.equal(state({ endsOn: '2026-12-31' }), 'Se ve en la tienda hasta el 31 de diciembre');
  assert.equal(state({ key: 'halloween' }), 'Se ve en la tienda');
  assert.equal(state({ key: 'halloween', startsOn: '2027-10-01' }), 'Empieza el 1 de octubre');
  assert.equal(state({ endsOn: '2026-12-20' }), 'Terminó el 20 de diciembre');
  assert.equal(state({}, '2027-03-01'), 'Vuelve el 1 de noviembre');
  assert.equal(state({ enabled: false }), 'Apagada');
});

test('un departamento sale una sola vez, en la región que de verdad se cobra', () => {
  const regions = withoutRepeated([{ label: 'Centro', baseRate: 14_000, departments: ['Huila', 'Tolima'] }, { label: 'Sur', baseRate: 19_000, departments: ['Cauca', 'Huila'] }]);
  assert.deepEqual(regions.map(({ departments }) => departments), [['Huila', 'Tolima'], ['Cauca']]);
});

test('no se guardan tarifas que la tienda no sepa cobrar', () => {
  const says = (more: object) => { const read = readShipping({ ...config(), ...more }); return 'error' in read ? read.error : 'bien'; };
  assert.deepEqual([says({}), says({ freeShippingThreshold: null }), says({ regions: [] }), says({ regions: [{ label: 'Bogotá', baseRate: null, departments: ['Bogotá D.C.'] }] }), says({ seasonalCampaign: campaign({ startsOn: '2026-12-31', endsOn: '2026-12-01' }) })],
    ['bien', 'Escribe desde qué monto el envío es gratis.', 'Faltan las tarifas por región.', 'Escribe la tarifa de Bogotá.', 'La campaña tiene que terminar después de empezar.']);
  // With free shipping for everybody, the amount is not used: an empty one does not stop it.
  assert.equal(says({ freeShippingAll: true, freeShippingThreshold: null }), 'bien');
});

test('lo guardado conserva los textos de la campaña que la pantalla ya no muestra', () => {
  const read = readShipping(config({ seasonalCampaign: campaign({ title: 'Mi título', startsOn: '' }) }));
  assert.ok('data' in read);
  assert.deepEqual([read.data.seasonalCampaign?.title, read.data.seasonalCampaign?.startsOn, read.data.freeShippingThreshold], ['Mi título', '', 70_000]);
});

const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
const show = (element: React.ReactElement) => renderToString(React.createElement(AppRouterContext.Provider, { value: router as never }, element)).replace(/<!-- -->/g, '').replace(/\u00a0/g, ' ');

test('la pantalla enseña la frase que lee el comprador', async () => {
  const { default: ShippingForm } = await import('../src/app/admin/shipping/ShippingForm');
  const view = (more: Partial<ShippingConfig> = {}) => show(React.createElement(ShippingForm, { saved: config(more), today: '2026-12-25', onSave: async () => {} }));
  assert.match(view(), /Envío gratis desde \$ 70\.000/);
  assert.match(view({ freeShippingAll: true }), /Envío gratis en todas las compras/);
  assert.match(view(), /Huila/);
});
