import { permission } from './users';

export interface AuditRow { id: number; action: string; path: string; method: string; reason: string | null; actorEmail: string | null; ip: string | null; metadata: unknown; createdAt: string }
export interface AuditPage { items: AuditRow[]; total: number; page: number; limit: number }

const STATUS: Record<string, string> = { PENDING: 'pendiente', APPROVED: 'pagado', DECLINED: 'rechazado', SHIPPED: 'enviado', CANCELLED: 'cancelado' };

/** What somebody did, as it would be told. What it does not know stays as it was written. */
export function auditWords({ reason, metadata }: Pick<AuditRow, 'reason' | 'metadata' | 'action' | 'path' | 'method'>): { text: string; href?: string } {
  const about = (metadata ?? {}) as Record<string, string | number | undefined>, person = about.targetName || about.targetEmail, who = person ? `a ${person}` : 'un usuario';
  const role = permission(String(about.targetRole))?.label.toLowerCase(), as = role ? ` como ${role}` : '';
  switch (reason) {
    case 'Created user': return { text: `Creó ${who}${as}` };
    case 'Updated user': return { text: `Cambió los datos ${person ? `de ${person}` : 'de un usuario'}${role ? `, que quedó${as}` : ''}` };
    case 'Deleted user': return { text: `Eliminó ${who}` };
    case 'Updated order': return { text: `Cambió un pedido${STATUS[String(about.status)] ? `, que quedó ${STATUS[String(about.status)]}` : ''}`, ...(about.orderId && { href: `/admin/orders?pedido=${about.orderId}` }) };
    case 'Deleted order': return { text: about.referenceCode ? `Eliminó el pedido ${about.referenceCode}` : 'Eliminó un pedido' };
    case 'Flushed queued emails for order': return { text: 'Reenvió los correos de un pedido' };
    case 'Flushed queued emails for all orders (admin)': return { text: 'Reenvió los correos pendientes' };
    case 'Unauthorized': return { text: 'Intentó reenviar correos sin permiso' };
    default: return { text: reason || 'Cambio en el panel' };
  }
}
