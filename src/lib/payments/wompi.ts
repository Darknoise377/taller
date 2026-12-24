import crypto from 'crypto';
import { OrderStatus } from '@prisma/client';
import { getBaseUrl } from '@/lib/site';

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
 * Asks Wompi's API, only possible with the private key. The key also decides which of its two APIs is asked, so a test
 * payment never counts in the real store.
 * @returns the answer, or null when there is none: without a valid key or because Wompi fails
 */
async function askWompi(path: string): Promise<{ data?: unknown } | null> {
  const key = process.env.WOMPI_PRIVATE_KEY?.trim();
  if (!key) {
    console.error('[Wompi] Falta WOMPI_PRIVATE_KEY: los pagos solo se confirman con el aviso de Wompi');
    return null;
  }

  const base = key.startsWith('prv_test_') ? 'https://sandbox.wompi.co/v1' : 'https://production.wompi.co/v1';
  try {
    const res = await fetch(`${base}${path}`, {
      headers: { Authorization: `Bearer ${key}` },
      cache: 'no-store',
      signal: AbortSignal.timeout(10_000),
    });
    if (res.ok) return (await res.json()) as { data?: unknown };
    console.error(`[Wompi] La consulta ${path} respondió ${res.status}`);
  } catch (error) {
    console.error(`[Wompi] No se pudo hacer la consulta ${path}:`, error);
  }
  return null;
}

/** What Wompi says about a payment, or null if it does not say it. */
export async function fetchWompiTransaction(id: string): Promise<WompiTransaction | null> {
  const payment = (await askWompi(`/transactions/${encodeURIComponent(id)}`))?.data as Partial<WompiTransaction> | undefined;
  return payment?.id && payment.reference ? (payment as WompiTransaction) : null;
}

/** Every attempt to pay an order, also those nobody told the store about. Null when Wompi does not say: it may be paid. */
export async function findWompiAttempts(reference: string): Promise<Pick<WompiTransaction, 'id' | 'status'>[] | null> {
  const answer = await askWompi(`/transactions?reference=${encodeURIComponent(reference)}`);
  if (!answer) return null;
  return Array.isArray(answer.data) ? answer.data.filter((attempt) => attempt?.id && attempt.reference === reference) : [];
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

/** Our own address to pay an order. It checks the order before opening Wompi and serves again after a rejection. */
export function payLink(referenceCode: string): string {
  return `${getBaseUrl()}/api/wompi/redirect?ref=${encodeURIComponent(referenceCode)}`;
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
