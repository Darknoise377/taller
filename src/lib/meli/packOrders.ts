import { meliApi } from './client';
import type { MeliOrderRow } from '../../app/admin/meli/types';

// Only look up unique paid packs in the displayed window. Inaccessible or shared
// shipments remain pending until a seller charge can be attributed to the order.
export async function singleOrderPacks(orders: Pick<MeliOrderRow, 'status' | 'rawPayload'>[]) {
  const ids = [...new Set(orders.filter(o => o.status.toLowerCase() === 'paid' && o.rawPayload?.pack_id != null)
    .map(o => String(o.rawPayload!.pack_id)))];
  const members = new Map<string, string>();
  for (let start = 0; start < ids.length; start += 5) {
    await Promise.all(ids.slice(start, start + 5).map(async id => {
      try {
        const pack = await meliApi.getPack(id);
        if (pack.orders.length === 1) members.set(id, String(pack.orders[0].id));
      } catch {
        // Keep the rest of the report available when pack details cannot be read.
      }
    }));
  }
  return members;
}
