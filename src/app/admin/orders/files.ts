import type { PanelOrder } from '@/lib/panel/orders';
import { download } from '../ui/download';

// Both libraries weigh more than the whole screen: they arrive when somebody asks for the file.
const today = () => new Date(Date.now() - 5 * 3_600_000).toISOString().slice(0, 10);

export async function saveWorkbook(orders: PanelOrder[]) {
  const { ordersWorkbook } = await import('@/lib/panel/orderFiles');
  download(`pedidos-${today()}.xlsx`, await (await ordersWorkbook(orders)).xlsx.writeBuffer());
}

export async function savePackingSlips(orders: PanelOrder[]) {
  const { packingSlips } = await import('@/lib/panel/orderFiles');
  download(`para-empacar-${orders.length === 1 ? `pedido-${orders[0].id}` : today()}.pdf`, (await packingSlips(orders)).output('blob'), 'application/pdf');
}
