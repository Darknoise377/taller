import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { campaignInSeason, DEFAULT_SEASONAL_CAMPAIGN, validCampaignDates } from '../src/config/shippingRates';

test('la campaña respeta fechas inclusivas, apagado y configuración anterior', () => {
  const campaign = { ...DEFAULT_SEASONAL_CAMPAIGN, startsOn: '2026-12-01', endsOn: '2027-01-06' };
  assert.equal(campaignInSeason(campaign, '2026-11-30'), false);
  assert.equal(campaignInSeason(campaign, campaign.startsOn), true);
  assert.equal(campaignInSeason(campaign, campaign.endsOn), true);
  assert.equal(campaignInSeason(campaign, '2027-01-07'), false);
  assert.equal(campaignInSeason({ ...campaign, enabled: false }, campaign.startsOn), false);
  assert.equal(campaignInSeason(DEFAULT_SEASONAL_CAMPAIGN, '2026-12-25'), true);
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
