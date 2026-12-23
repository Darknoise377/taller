import type { MeliOrderRow } from '@/app/admin/meli/types';
import { orderAmounts } from './orderAmounts';

// Allocate whole COP by gross value, using cumulative rounding to conserve the shipment total.
export function allocateShipping(rows: MeliOrderRow[], packs: Map<string, string[]>) {
  const groups = new Map<string, MeliOrderRow[]>();
  for (const row of rows) {
    const shipment = row.shipmentId || row.rawPayload?.shipping?.id;
    if (!shipment) continue;
    const key = String(shipment);
    const group = groups.get(key) ?? [];
    group.push(row);
    groups.set(key, group);
  }
  const amounts = new Map<string, number | null>();
  for (const group of groups.values()) {
    const sorted = group.sort((a, b) => a.meliOrderId.localeCompare(b.meliOrderId));
    const first = sorted[0];
    const packId = first.rawPayload?.pack_id;
    if (!packId && group.length === 1) continue;
    const members = packId != null ? packs.get(String(packId)) : undefined;
    const charge = first.realShippingCost;
    const complete = members && members.length === sorted.length && sorted.every(row =>
      members.includes(row.meliOrderId) && row.rawPayload?.pack_id === packId && row.realShippingCost === charge);
    const lines = sorted.map(row => orderAmounts(row, null));
    const gross = lines.reduce((sum, line) => sum + (line.gross ?? 0), 0);
    const valid = complete && charge != null && Number.isSafeInteger(charge) && charge >= 0
      && gross > 0 && lines.every(line => line.paid && line.gross != null);
    let cumulative = 0;
    let previous = 0;
    sorted.forEach((row, index) => {
      if (!valid || charge == null) {
        amounts.set(row.meliOrderId, row.realShippingCost === 0 ? 0 : null);
        return;
      }
      cumulative += lines[index].gross ?? 0;
      const subtotal = Math.round(charge * cumulative / gross);
      amounts.set(row.meliOrderId, subtotal - previous);
      previous = subtotal;
    });
  }
  return amounts;
}
