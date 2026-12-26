import { NextResponse, type NextRequest } from 'next/server';
import { OrderStatus } from '@prisma/client';
import { z } from 'zod';
import { hasRole } from '@/config/adminMenu';
import { OrderStatusLabels } from '@/constants/order';
import { orderForEmail, sendOrderStatusChangedEmail } from '@/lib/email/orderEmails';
import { holdOrderStock, OrderChangedError, releaseOrderStock, shouldReleaseStockForStatus } from '@/lib/orders/restoreStock';
import { canTransitionOrderStatus } from '@/lib/orders/status';
import { toShip } from '@/lib/panel/orders';
import { ORDER_VIEW, orderView } from '@/lib/panel/orderView';
import { prisma } from '@/lib/prisma';
import { getRequestActorFromCookie, writeSecurityAuditLog } from '@/lib/security/auditDb';

type Context = { params: Promise<{ id: string }> };
const refuse = (error: string, status: number) => NextResponse.json({ error }, { status });

const needed = (max: number, missing: string) => z.string().trim().min(1, missing).max(max);
const optional = (max: number) => z.string().trim().max(max).nullable().transform((text) => text || null);
/** The buyer opens it from the email and from the account: only an address of the web. */
const webAddress = optional(500).transform((text, context) => {
  if (!text) return null;
  const written = /^[a-z]+:/i.test(text) ? text : `https://${text}`;
  if (/^https?:\/\/[^/\s]+\.[^/\s]+/i.test(written) && URL.canParse(written)) return new URL(written).href;
  context.addIssue({ code: 'custom', message: 'El enlace para rastrear no es una dirección válida.' });
  return z.NEVER;
});
const changes = z.object({
  status: z.nativeEnum(OrderStatus),
  trackingNumber: optional(80), trackingUrl: webAddress,
  customerName: needed(200, 'Falta el nombre.'), phone: needed(30, 'Falta el celular.'), address: needed(500, 'Falta la dirección.'), city: needed(200, 'Falta la ciudad.'),
  department: optional(200), postalCode: optional(20), cedula: optional(30),
}).partial();

async function readRequest(req: NextRequest, { params }: Context) {
  const { id } = await params;
  const actor = await getRequestActorFromCookie(req);
  return {
    orderId: /^\d{1,9}$/.test(id) ? Number(id) : 0, actor,
    audit: (reason: string, metadata: Record<string, unknown>) => writeSecurityAuditLog({
      action: 'SENSITIVE_ACTION', path: `/api/orders/${id}`, method: req.method, actorId: actor?.id, actorEmail: actor?.email, actorRole: actor?.role, reason, metadata,
      ip: req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown', userAgent: req.headers.get('user-agent') ?? 'unknown',
    }),
  };
}

/** The state of an order, its tracking number or the data to send it. The buyer receives an email when the state changes. */
export async function PATCH(req: NextRequest, context: Context) {
  try {
    const { orderId, actor, audit } = await readRequest(req, context);
    if (!actor || !hasRole(actor.role, 'ADMIN')) return refuse('Tu usuario no puede cambiar pedidos.', 403);
    const read = changes.safeParse(await req.json());
    if (!read.success) return refuse(read.error.issues[0]?.message ?? 'Revisa los datos.', 400);
    const { status, ...data } = read.data;

    const before = await prisma.order.findUnique({ where: { id: orderId }, select: { status: true, paymentMethod: true } });
    if (!before) return refuse('Ese pedido no existe.', 404);
    if (status && !canTransitionOrderStatus(before.status, status) && !(status === 'SHIPPED' && toShip(before))) {
      return refuse(before.status === 'PENDING' ? 'Este pedido todavía no tiene el pago confirmado.' : `Un pedido ${OrderStatusLabels[before.status].toLowerCase()} no puede pasar a ${OrderStatusLabels[status].toLowerCase()}.`, 400);
    }

    const order = await prisma.$transaction(async (tx) => {
      // Wompi or another person may have changed it after it was read.
      const { count } = await tx.order.updateMany({ where: { id: orderId, status: before.status }, data: { ...data, ...(status && { status }) } });
      if (!count) throw new OrderChangedError();
      if (status && shouldReleaseStockForStatus(status)) await releaseOrderStock(orderId, tx);
      // A payment link holds nothing until it is paid, also when the money came another way. Without units, the order stays marked.
      if (status === 'APPROVED') await holdOrderStock(orderId, tx);
      return tx.order.findUniqueOrThrow({ where: { id: orderId }, select: { ...ORDER_VIEW, currency: true } });
    });
    await audit('Updated order', { orderId, status: order.status });

    let unsent = false;
    if (order.status !== before.status) {
      await sendOrderStatusChangedEmail({ order: orderForEmail(order), previousStatus: before.status, newStatus: order.status, trackingNumber: order.trackingNumber, trackingUrl: order.trackingUrl })
        .catch((error) => { unsent = true; console.error('No salió el correo del cambio de estado:', error); });
    }
    return NextResponse.json({ ...orderView(order), unsent });
  } catch (error) {
    if (error instanceof OrderChangedError) return refuse('El pedido cambió mientras lo mirabas. Actualiza y revísalo otra vez.', 409);
    console.error('❌ Error al actualizar el pedido:', error);
    return refuse('No se pudo guardar. Intenta otra vez.', 500);
  }
}

/** Takes an order out of the records. Its units go back on sale if it still held them. */
export async function DELETE(req: NextRequest, context: Context) {
  try {
    const { orderId, actor, audit } = await readRequest(req, context);
    if (!actor || !hasRole(actor.role, 'SUPERADMIN')) return refuse('Solo el administrador principal elimina pedidos.', 403);
    const order = await prisma.$transaction(async (tx) => {
      const found = await tx.order.findUnique({ where: { id: orderId }, select: { referenceCode: true } });
      if (!found) return null;
      await releaseOrderStock(orderId, tx);
      await tx.orderCombo.deleteMany({ where: { orderId } });
      await tx.orderProduct.deleteMany({ where: { orderId } });
      await tx.order.delete({ where: { id: orderId } });
      return found;
    });
    if (!order) return refuse('Ese pedido no existe.', 404);
    await audit('Deleted order', { orderId, referenceCode: order.referenceCode });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('❌ Error al eliminar el pedido:', error);
    return refuse('No se pudo eliminar. Intenta otra vez.', 500);
  }
}
