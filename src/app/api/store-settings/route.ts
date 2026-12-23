import { NextResponse } from "next/server";
import { getShippingConfig } from "@/lib/store/getShippingConfig";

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
    // Never the defaults: the page would swap the saved amounts for them.
    return NextResponse.json({ error: "Configuración no disponible" }, { status: 503 });
  }
}
