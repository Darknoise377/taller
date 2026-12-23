"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { loadPublicStoreSettings } from '@/lib/store/publicSettings';
import { DEFAULT_SHIPPING_CONFIG, SHIPPING_REGIONS } from "@/config/shippingRates";
import type { ShippingConfig } from "@/config/shippingRates";

const ShippingConfigContext = createContext<ShippingConfig>(DEFAULT_SHIPPING_CONFIG);

/** Shares the settings read by the server, so the first HTML and the first browser render carry the same amounts. */
export function ShippingConfigProvider({ initial, children }: { initial: ShippingConfig; children: ReactNode }) {
  const [config, setConfig] = useState(initial);

  // A cached page can be older than the last change made in the admin panel.
  useEffect(() => {
    let active = true;
    loadPublicStoreSettings()
      .then((data) => {
        const latest = data?.shippingRules;
        if (!active || !latest) return;
        setConfig((current) => JSON.stringify(current) === JSON.stringify(latest) ? current : latest);
      })
      .catch(() => {
        // Keep the amounts written by the server.
      });
    return () => { active = false; };
  }, []);

  return <ShippingConfigContext.Provider value={config}>{children}</ShippingConfigContext.Provider>;
}

export interface ShippingConfigResult {
  config: ShippingConfig;
  /** Lowest baseRate across all regions (Bogotá = 9,000) */
  minShippingRate: number;
  /** Average baseRate across all regions */
  avgShippingRate: number;
  freeShippingThreshold: number;
  isFreeShippingAll: boolean;
}

export function useShippingConfig(): ShippingConfigResult {
  const config = useContext(ShippingConfigContext);

  const rates = config.regions.map((r) => r.baseRate);
  const minShippingRate = rates.length ? Math.min(...rates) : SHIPPING_REGIONS[0].baseRate;
  const avgShippingRate = rates.length
    ? Math.round(rates.reduce((a, b) => a + b, 0) / rates.length)
    : 14_000;

  return {
    config,
    minShippingRate,
    avgShippingRate,
    freeShippingThreshold: config.freeShippingThreshold,
    isFreeShippingAll: config.freeShippingAll,
  };
}
