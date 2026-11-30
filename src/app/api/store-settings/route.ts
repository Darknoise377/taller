import { NextResponse } from "next/server";
import { getShippingConfig } from "@/lib/store/getShippingConfig";
import { DEFAULT_SHIPPING_CONFIG } from "@/config/shippingRates";

/**
 * GET /api/store-settings
 * Public endpoint — returns current shipping config.
 * Falls back to defaults if no DB row exists yet.
 */
export async function GET() {
  try {
    const shippingRules = await getShippingConfig();

    return NextResponse.json(
      { shippingRules, seasonalCampaign: shippingRules.seasonalCampaign },
      { status: 200 },
    );
  } catch (error) {
    console.error("Error loading store settings:", error);
    return NextResponse.json(
      {
        shippingRules: DEFAULT_SHIPPING_CONFIG,
        seasonalCampaign: DEFAULT_SHIPPING_CONFIG.seasonalCampaign,
      },
      { status: 200 },
    );
  }
}
