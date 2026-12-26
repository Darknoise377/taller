'use client';

import { useEffect, useState } from 'react';
import { track } from '@vercel/analytics';
import { useSearchParams } from 'next/navigation';
import { askOrderStatus, askPaymentStatus } from '@/lib/payments/paymentStatus';
import PaymentResult, { type PaymentState } from './PaymentResult';

/** Counted once for each order, even if the page is opened again. */
function countPayment(code: string) {
  try {
    const key = 'pago-medido-' + code;
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, '1');
    track('pago_wompi_confirmado_al_regresar');
  } catch { /* Storage may be unavailable. */ }
}

export default function ResponseClient() {
  const params = useSearchParams();
  const code = params?.get('referenceCode') ?? null, payment = params?.get('id') ?? null;
  // The payment link did not open Wompi, and says why.
  const stopped = params?.get('agotado') ? 'SOLD_OUT' : params?.get('cerrado') ? 'CLOSED' : null;
  const [answer, setAnswer] = useState<PaymentState | null>(null);

  useEffect(() => {
    if (stopped || !code) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // A bank transfer can be confirmed after the buyer comes back: the page asks again for a minute.
    const ask = async (attempt: number) => {
      const status = await (payment ? askPaymentStatus(payment, code) : askOrderStatus(code));
      if (!active) return;
      setAnswer(status);
      if (payment && status === 'APPROVED') countPayment(code);
      if (payment && status === 'PENDING' && attempt < 12) timer = setTimeout(() => void ask(attempt + 1), 5000);
    };
    void ask(1);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [code, payment, stopped]);

  return <PaymentResult status={stopped ?? (code ? answer : 'UNKNOWN')} code={code} />;
}
