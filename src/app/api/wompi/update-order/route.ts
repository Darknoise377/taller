import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { OrderStatus, PaymentMethod } from "@prisma/client";
import { rateLimit } from "@/lib/rateLimit";
import { fetchWompiTransaction } from "@/lib/payments/wompi";
import { applyWompiPayment, isPaidOrder } from "@/lib/orders/wompiPayment";

const REF_RE = /^[a-zA-Z0-9_\-]{1,120}$/;
const TX_RE  = /^[a-zA-Z0-9_\-]{1,100}$/;

/**
 * POST /api/wompi/update-order
 * The buyer is back from Wompi with the number of a payment. Anyone can call this, so nothing in the request is
 * believed: Wompi says what happened, and the payment must name this order.
 */
export async function POST(req: NextRequest) {
  // The page of the payment asks every five seconds for a minute: the stricter cap would leave a paid order «en proceso».
  const rl = await rateLimit(req, { keyPrefix: "wompi-update-order", windowMs: 60_000, max: 30, relaxed: true });
  if (!rl.ok) {
    return NextResponse.json({ error: "Demasiadas solicitudes" }, { status: 429 });
  }

  let body: { transactionId?: unknown; referenceCode?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "JSON inválido" }, { status: 400 });
  }

  const transactionId =
    typeof body.transactionId === "string" ? body.transactionId.trim() : null;
  const referenceCode =
    typeof body.referenceCode === "string" ? body.referenceCode.trim() : null;

  if (!transactionId || !TX_RE.test(transactionId)) {
    return NextResponse.json({ error: "transactionId inválido" }, { status: 400 });
  }
  if (!referenceCode || !REF_RE.test(referenceCode)) {
    return NextResponse.json({ error: "referenceCode inválido" }, { status: 400 });
  }

  const order = await prisma.order.findUnique({
    where: { referenceCode },
    select: { status: true, paymentMethod: true, transactionId: true },
  });

  if (!order) {
    return NextResponse.json({ error: "Orden no encontrada" }, { status: 404 });
  }

  if (order.paymentMethod !== PaymentMethod.WOMPI) {
    return NextResponse.json({ error: "Esta orden no corresponde a Wompi" }, { status: 400 });
  }

  if (isPaidOrder(order.status)) {
    return NextResponse.json({ status: "APPROVED" });
  }

  const payment = await fetchWompiTransaction(transactionId);
  if (!payment) {
    // Only Wompi's notice is left, and what the order says counts only if it was about this same payment.
    const declined = order.status === OrderStatus.DECLINED && order.transactionId === transactionId;
    return NextResponse.json({ status: declined ? "DECLINED" : "PENDING" });
  }

  const result = payment.reference === referenceCode ? await applyWompiPayment(payment, payment) : "MISMATCH";
  if (result === "MISMATCH" || result === "UNKNOWN_ORDER") {
    console.error(`❌ El pago ${transactionId} no corresponde al pedido ${referenceCode}`);
    return NextResponse.json({ error: "El pago no corresponde a este pedido" }, { status: 422 });
  }

  return NextResponse.json({ status: result });
}
