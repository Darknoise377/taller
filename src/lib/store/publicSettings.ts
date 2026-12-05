import type { ShippingConfig, SeasonalCampaignConfig } from '@/config/shippingRates';

type PublicStoreSettings = {
  shippingRules?: ShippingConfig;
  seasonalCampaign?: SeasonalCampaignConfig;
};

let pendingSettings: Promise<PublicStoreSettings | null> | undefined;

export function loadPublicStoreSettings() {
  pendingSettings ??= fetch('/api/store-settings')
    .then(async response => response.ok ? await response.json() as PublicStoreSettings : null)
    .finally(() => { pendingSettings = undefined; });
  return pendingSettings;
}
