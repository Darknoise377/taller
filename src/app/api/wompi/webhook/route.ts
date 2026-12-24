import { NextResponse } from 'next/server';
import { isValidWompiWebhookSignature, type WompiWebhookPayload } from '@/lib/payments/wompi';
import { applyWompiPayment } from '@/lib/orders/wompiPayment';

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as WompiWebhookPayload;
    const transaction = body.data?.transaction;

    if (!transaction?.reference || !transaction.id || !transaction.currency) {
      return NextResponse.json({ error: 'Payload inválido de Wompi' }, { status: 400 });
    }

    const wompiEventsSecret = process.env.WOMPI_EVENTS_SECRET;
    if (!wompiEventsSecret) {
      console.error('WOMPI_EVENTS_SECRET no está configurado');
      return NextResponse.json({ error: 'Configuración incompleta del servidor' }, { status: 500 });
    }

    if (!isValidWompiWebhookSignature(body, wompiEventsSecret)) {
      return NextResponse.json({ error: 'Firma inválida de Wompi' }, { status: 400 });
    }

    const { id, reference } = transaction;
    const result = await applyWompiPayment({ ...transaction, id, reference }, body);
    if (result === 'UNKNOWN_ORDER') {
      return NextResponse.json({ error: 'Orden no encontrada' }, { status: 404 });
    }

    // Any other answer makes Wompi repeat the notice, and a payment that does not match never will.
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error('❌ Error en webhook de Wompi:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
