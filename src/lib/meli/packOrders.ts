import { meliApi } from './client';
import type { MeliOrderRow } from '../../app/admin/meli/types';

const verified = new Map<string, { ids: string[]; expires: number }>();

// Only look up unique paid packs in the displayed window. Inaccessible or shared
// shipments remain pending until a seller charge can be attributed to the order.
export async function packOrders(orders: Pick<MeliOrderRow, 'status' | 'rawPayload'>[]) {
  const ids = [...new Set(orders.filter(o => o.status.toLowerCase() === 'paid' && o.rawPayload?.pack_id != null)
    .map(o => String(o.rawPayload!.pack_id)))];
  const members = new Map<string, string[]>();
  for (let start = 0; start < ids.length; start += 5) {
    await Promise.all(ids.slice(start, start + 5).map(async id => {
      try {
        const hit = verified.get(id);
        if (hit && hit.expires > Date.now()) {
          members.set(id, hit.ids);
          return;
        }
        const pack = await meliApi.getPack(id);
        const orderIds = pack.orders.map(order => String(order.id));
        if (verified.size >= 1000) verified.clear();
        verified.set(id, { ids: orderIds, expires: Date.now() + 300000 });
        members.set(id, orderIds);
      } catch {
        // Keep the rest of the report available when pack details cannot be read.
      }
    }));
  }
  return members;
}
