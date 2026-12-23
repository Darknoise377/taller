/**
 * Avisos de Mercado Libre. MeLi no los firma, así que un aviso solo dice qué orden, envío o
 * publicación hay que volver a leer. Los datos siempre se consultan con la cuenta conectada.
 */
export type Notice = {
  type: string;
  payload: { topic: string; resource: string; receivedAt: string; orderId?: string };
  /** Identifica un trabajo en espera por el mismo recurso. */
  same: { path: string[]; equals: string };
};

const TOPICS: Record<string, RegExp> = {
  orders_v2: /^\/orders\/(\d{1,20})$/,
  shipments: /^\/shipments\/(\d{1,20})$/,
  items: /^\/items\/(MCO\d{1,20})$/,
};

/** Devuelve null si el aviso no es de esta cuenta y aplicación o no trae un recurso conocido. */
export function readNotice(raw: string, account: { seller?: string; appId?: string }, now = new Date()): Notice | null {
  let body: { topic?: unknown; resource?: unknown; user_id?: unknown; application_id?: unknown } | null;
  try { body = JSON.parse(raw); } catch { return null; }
  if (!body || !account.seller || String(body.user_id) !== account.seller) return null;
  if (account.appId && body.application_id != null && String(body.application_id) !== account.appId) return null;
  const { topic } = body;
  if (typeof topic !== 'string' || typeof body.resource !== 'string' || !Object.hasOwn(TOPICS, topic)) return null;
  const resource = body.resource.split('?')[0];
  const id = resource.match(TOPICS[topic])?.[1];
  if (!id) return null;
  const order = topic === 'orders_v2';
  return {
    type: 'MELI_' + topic.toUpperCase(),
    // The order id lets reconciliation see that this order is already waiting.
    payload: { topic, resource, receivedAt: now.toISOString(), ...(order && { orderId: id }) },
    same: order ? { path: ['orderId'], equals: id } : { path: ['resource'], equals: resource },
  };
}
