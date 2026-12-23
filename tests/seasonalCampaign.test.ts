import { test } from 'node:test';
import assert from 'node:assert/strict';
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
