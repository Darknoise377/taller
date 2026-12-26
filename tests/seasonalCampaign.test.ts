import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import SeasonalGlobalTheme, { useStoreSeason } from '../src/components/SeasonalGlobalTheme';
import { campaignInSeason, DEFAULT_SEASONAL_CAMPAIGN, DEFAULT_SHIPPING_CONFIG, validCampaignDates, type SeasonalCampaignConfig } from '../src/config/shippingRates';
import { ShippingConfigProvider } from '../src/hooks/useShippingConfig';

// The test runner compiles JSX to React.createElement, so React must be reachable from the components.
Object.assign(globalThis, { React });

const Texts = () => useStoreSeason().isNavidad ? 'textos de Navidad' : 'textos clásicos';

/** What the server writes on a given day with a given saved campaign. */
function page(campaign: Partial<SeasonalCampaignConfig>, today: string) {
  const theme = { today, children: React.createElement(Texts) };
  const initial = { ...DEFAULT_SHIPPING_CONFIG, seasonalCampaign: { ...DEFAULT_SEASONAL_CAMPAIGN, ...campaign } };
  const props = { initial, children: React.createElement(SeasonalGlobalTheme, theme) };
  return renderToString(React.createElement(ShippingConfigProvider, props));
}

/** What the page's own script writes on <html> before painting, at a given moment and with the visitor's saved choice. */
function paintedWith(html: string, moment: string, choice: () => string | null = () => null) {
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
  assert.ok(script, 'la página no decide el tema antes de pintar');
  const documentElement = { dataset: {} as Record<string, string> };
  class Clock extends Date { static now() { return Date.parse(moment); } }
  runInNewContext(script, { Date: Clock, document: { documentElement }, localStorage: { getItem: choice } });
  return documentElement.dataset;
}
const firstPaint = (...page: Parameters<typeof paintedWith>) => paintedWith(...page).seasonTheme;

test('la campaña respeta fechas inclusivas, apagado y configuración anterior', () => {
  const campaign = { ...DEFAULT_SEASONAL_CAMPAIGN, startsOn: '2026-12-01', endsOn: '2027-01-06' };
  assert.equal(campaignInSeason(campaign, '2026-11-30'), false);
  assert.equal(campaignInSeason(campaign, campaign.startsOn), true);
  assert.equal(campaignInSeason(campaign, campaign.endsOn), true);
  assert.equal(campaignInSeason(campaign, '2027-01-07'), false);
  assert.equal(campaignInSeason({ ...campaign, enabled: false }, campaign.startsOn), false);
  assert.equal(campaignInSeason(DEFAULT_SEASONAL_CAMPAIGN, '2026-12-25'), true);
});

// The store had Christmas on without a last day: in March it would still have the lights on.
test('sin último día, la Navidad se apaga sola después de Reyes y vuelve en noviembre', () => {
  const shown = (day: string, campaign: Partial<SeasonalCampaignConfig> = {}) => campaignInSeason({ ...DEFAULT_SEASONAL_CAMPAIGN, ...campaign }, day);
  assert.deepEqual(['2027-01-06', '2027-01-07', '2027-10-31', '2027-11-01'].map((day) => shown(day)), [true, false, false, true]);
  assert.equal(shown('2027-01-31', { endsOn: '2027-01-31' }), true, 'el día que eligió la tienda manda');
  assert.equal(shown('2027-06-01', { key: 'halloween' }), true, 'las otras campañas siguen hasta que alguien las apague');
  const lastDay = page({}, '2027-01-06');
  assert.equal(firstPaint(lastDay, '2027-01-07T04:59:59Z'), 'navidad');
  assert.equal(firstPaint(lastDay, '2027-01-07T05:00:00Z'), 'none');
});

test('la configuración admite fechas abiertas y rechaza fechas imposibles o invertidas', () => {
  assert.ok(validCampaignDates(DEFAULT_SEASONAL_CAMPAIGN));
  assert.ok(validCampaignDates({ ...DEFAULT_SEASONAL_CAMPAIGN, endsOn: '2028-02-29' }));
  assert.equal(validCampaignDates({ ...DEFAULT_SEASONAL_CAMPAIGN, startsOn: '2026-02-29' }), false);
  assert.equal(validCampaignDates({ ...DEFAULT_SEASONAL_CAMPAIGN, startsOn: '2027-01-07', endsOn: '2027-01-06' }), false);
});

test('los degradados navideños no dejan transparentes los botones', () => {
  const css = readFileSync('src/styles/globals.css', 'utf8');
  const colors = [...css.matchAll(/--tw-gradient-(?:from|via|to):\s*([^;]+);/g)].map(match => match[1]);
  assert.ok(colors.length > 0);
  // Tailwind 4 registers these variables as <color>: a value with a position is invalid and becomes transparent.
  for (const color of colors) assert.match(color, /^#[0-9a-f]{6} !important$/i);
  assert.ok(!css.includes('--tw-gradient-stops'));
});

test('el servidor escribe los textos según la campaña guardada y el día', () => {
  assert.match(page({}, '2026-12-25'), /textos de Navidad/);
  assert.match(page({ startsOn: '2026-12-01', endsOn: '2027-01-06' }, '2027-01-06'), /textos de Navidad/);
  assert.match(page({ endsOn: '2027-01-06' }, '2027-01-07'), /textos clásicos/);
  assert.match(page({ enabled: false }, '2026-12-25'), /textos clásicos/);
});

test('la portada y los colores se deciden antes de pintar, aunque la página guardada sea de otro día', () => {
  const lastDay = page({ endsOn: '2027-01-06' }, '2027-01-06');
  assert.equal(firstPaint(lastDay, '2027-01-07T04:59:59Z'), 'navidad');
  assert.equal(firstPaint(lastDay, '2027-01-07T05:00:00Z'), 'none');
  assert.equal(firstPaint(page({ enabled: false }, '2026-12-25'), '2026-12-25T15:00:00Z'), 'none');
});

test('la intensidad y el movimiento también se deciden antes de pintar', () => {
  // Written later, each one makes the browser calculate the styles of the whole page again.
  const noon = '2026-12-25T17:00:00Z';
  assert.deepEqual({ ...paintedWith(page({}, '2026-12-25'), noon) },
    { seasonTheme: 'navidad', seasonIntensity: 'full', seasonMotion: 'on' });
  assert.deepEqual({ ...paintedWith(page({ intensity: 'subtle', animationsEnabled: false }, '2026-12-25'), noon) },
    { seasonTheme: 'navidad', seasonIntensity: 'subtle', seasonMotion: 'off' });
});

test('la portada respeta al visitante que eligió el tema clásico', () => {
  const noon = '2026-12-25T17:00:00Z';
  assert.equal(firstPaint(page({}, '2026-12-25'), noon, () => 'none'), 'none');
  assert.equal(firstPaint(page({ key: 'halloween' }, '2026-12-25'), noon, () => 'none'), 'halloween');
  assert.equal(firstPaint(page({}, '2026-12-25'), noon, () => { throw new Error('almacenamiento bloqueado'); }), 'navidad');
});

test('la configuración de la campaña no puede cerrar el script de la página', () => {
  assert.doesNotMatch(page({ key: '</script><b>' as SeasonalCampaignConfig['key'] }, '2026-12-25'), /<b>/);
});
