/** What the buyer reads when they come back from Wompi. */
export type ReturnStatus = 'APPROVED' | 'DECLINED' | 'PENDING' | 'UNKNOWN';

/** What the store says of an order when the buyer comes without a payment to ask about. */
export async function askOrderStatus(referenceCode: string): Promise<ReturnStatus | 'WAITING'> {
  try {
    const res = await fetch('/api/orders/status/' + encodeURIComponent(referenceCode), { cache: 'no-store' });
    if (!res.ok) return 'UNKNOWN';
    const { status, payable } = (await res.json()) as { status: string; payable: boolean };
    if (payable) return status === 'DECLINED' ? 'DECLINED' : 'WAITING';
    if (status === 'APPROVED' || status === 'SHIPPED') return 'APPROVED';
    return status === 'PENDING' || status === 'DECLINED' ? status : 'UNKNOWN';
  } catch {
    return 'UNKNOWN';
  }
}

/**
 * Asks the store about a payment. A server that does not answer decides nothing: the payment may still be on its way,
 * so the buyer sees it in progress and the page asks again.
 */
export async function askPaymentStatus(transactionId: string, referenceCode: string): Promise<ReturnStatus> {
  try {
    const res = await fetch('/api/wompi/update-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ transactionId, referenceCode }),
      cache: 'no-store',
    });
    if (res.status === 429 || res.status >= 500) return 'PENDING';
    if (!res.ok) return 'UNKNOWN';
    return ((await res.json()) as { status: ReturnStatus }).status;
  } catch {
    return 'PENDING';
  }
}
