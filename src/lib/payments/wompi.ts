import crypto from 'crypto';
import { OrderStatus } from '@prisma/client';

export type WompiWebhookPayload = {
  event?: string;
  timestamp?: number;
  data?: {
    transaction?: {
      id?: string;
      status?: string;
      amount_in_cents?: number;
      reference?: string;
      currency?: string;
      payment_method_type?: string;
    };
  };
  signature?: {
    checksum?: string;
    properties?: string[];
  };
};

export type WompiTransaction = NonNullable<NonNullable<WompiWebhookPayload['data']>['transaction']> & {
  id: string;
  reference: string;
};

/**
 * Asks Wompi about a payment. Null when it gives no answer: without the private key it says that no payment exists.
 * The key also decides which of Wompi's two APIs is asked, so a test payment never counts in the real store.
 */
export async function fetchWompiTransaction(id: string): Promise<WompiTransaction | null> {
  const key = process.env.WOMPI_PRIVATE_KEY?.trim();
  if (!key) {
    console.error('[Wompi] Falta WOMPI_PRIVATE_KEY: los pagos solo se confirman con el aviso de Wompi');
    return null;
  }

  const base = key.startsWith('prv_test_') ? 'https://sandbox.wompi.co/v1' : 'https://production.wompi.co/v1';
  try {
    const res = await fetch(`${base}/transactions/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Bearer ${key}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error(`[Wompi] La consulta del pago ${id} respondió ${res.status}`);
      return null;
    }
    const { data } = (await res.json()) as { data?: Partial<WompiTransaction> };
    return data?.id && data.reference ? (data as WompiTransaction) : null;
  } catch (error) {
    console.error(`[Wompi] No se pudo consultar el pago ${id}:`, error);
    return null;
  }
}

export function buildWompiIntegritySignature(input: {
  reference: string;
  amountInCents: number;
  currency: string;
  integritySecret: string;
}): string {
  const data = `${input.reference}${input.amountInCents}${input.currency}${input.integritySecret}`;
  return crypto.createHash('sha256').update(data).digest('hex');
}

const DEFAULT_WOMPI_CHECKOUT_URL = 'https://checkout.wompi.co/p/';

/** Builds a Wompi checkout URL for an order, or undefined if credentials are missing. */
export function buildWompiCheckoutUrl(order: {
  referenceCode: string;
  total: number;
  currency: string;
  customerEmail: string;
  customerName: string;
  phone: string;
  baseUrl?: string;
}): string | undefined {
  const publicKey = process.env.WOMPI_PUBLIC_KEY;
  const integritySecret = process.env.WOMPI_INTEGRITY_SECRET;
  if (!publicKey || !integritySecret) return undefined;

  const baseUrl = order.baseUrl ?? process.env.NEXT_PUBLIC_BASE_URL ?? 'http://localhost:3000';
  const checkoutBase = process.env.WOMPI_CHECKOUT_URL ?? DEFAULT_WOMPI_CHECKOUT_URL;
  const amountInCents = Math.round(Number(order.total) * 100);

  const redirectUrl = new URL('/checkout/response', baseUrl);
  redirectUrl.searchParams.set('referenceCode', order.referenceCode);
  redirectUrl.searchParams.set('provider', 'wompi');

  const integrity = buildWompiIntegritySignature({
    reference: order.referenceCode,
    amountInCents,
    currency: order.currency,
    integritySecret,
  });

  const checkoutUrl = new URL(checkoutBase);
  checkoutUrl.searchParams.set('public-key', publicKey);
  checkoutUrl.searchParams.set('currency', order.currency);
  checkoutUrl.searchParams.set('amount-in-cents', String(amountInCents));
  checkoutUrl.searchParams.set('reference', order.referenceCode);
  checkoutUrl.searchParams.set('redirect-url', redirectUrl.toString());
  checkoutUrl.searchParams.set('signature:integrity', integrity);
  checkoutUrl.searchParams.set('customer-data:email', order.customerEmail);
  checkoutUrl.searchParams.set('customer-data:full-name', order.customerName);
  checkoutUrl.searchParams.set('customer-data:phone-number', order.phone);

  return checkoutUrl.toString();
}

function getValueByPath(source: unknown, path: string): string {
  const resolved = path.split('.').reduce<unknown>((acc, key) => {
    if (!acc || typeof acc !== 'object') return undefined;
    return (acc as Record<string, unknown>)[key];
  }, source);

  if (resolved === null || resolved === undefined) return '';
  return String(resolved);
}

export function isValidWompiWebhookSignature(
  payload: WompiWebhookPayload,
  eventsSecret: string
): boolean {
  const checksum = payload.signature?.checksum;
  const properties = payload.signature?.properties;
  const timestamp = payload.timestamp;

  if (!checksum || !properties?.length || !timestamp) return false;

  const values = properties.map((property) => getValueByPath(payload.data, property)).join('');
  const signed = `${values}${timestamp}${eventsSecret}`;
  const expected = crypto.createHash('sha256').update(signed).digest('hex');

  return checksum.toLowerCase() === expected.toLowerCase();
}

export function mapWompiStatusToOrderStatus(status?: string): OrderStatus {
  switch ((status || '').toUpperCase()) {
    case 'APPROVED':
      return OrderStatus.APPROVED;
    case 'DECLINED':
    case 'ERROR':
    case 'VOIDED':
      return OrderStatus.DECLINED;
    case 'PENDING':
    default:
      return OrderStatus.PENDING;
  }
}
