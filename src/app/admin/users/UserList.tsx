import { permission, type PanelUser } from '@/lib/panel/users';
import { dayName } from '@/lib/panel/period';
import { Card, Empty, Pill, Rows } from '../ui/kit';

interface Props { users: PanelUser[]; /** Who is looking. */ me?: string; onOpen: (id: string) => void }

export default function UserList({ users, me, onOpen }: Props) {
  const since = (moment: string) => `${dayName(Date.parse(moment))} de ${new Date(moment).getFullYear()}`;
  const staff = users.filter(({ role }) => role !== 'CUSTOMER'), buyers = users.filter(({ role }) => role === 'CUSTOMER');
  return (
    <div className="grid gap-4">
      <Card title="Entran al panel">
        <Rows rows={staff.map(({ id, name, email, role }) => ({
          key: id, onOpen: () => onOpen(id), title: `${name || email}${id === me ? ' (tú)' : ''}`, side: <Pill tone={role === 'SUPERADMIN' ? 'good' : 'calm'}>{permission(role)?.label}</Pill>, note: <span className="block [overflow-wrap:anywhere]">{name ? email : permission(role)?.text}</span>,
        }))} />
      </Card>
      <Card title="Clientes con cuenta" text="Se registraron en la tienda para comprar. No entran al panel.">
        {buyers.length ? <Rows rows={buyers.map(({ id, name, email, createdAt, orders }) => ({
          key: id, onOpen: () => onOpen(id), title: name || email, side: orders ? `${orders} ${orders === 1 ? 'pedido' : 'pedidos'}` : undefined, note: <><span className="[overflow-wrap:anywhere]">{name && `${email}, `}</span>{name ? 'desde' : 'Desde'} el {since(createdAt)}</>,
        }))} /> : <Empty title="Nadie se ha registrado todavía">También se puede comprar sin crear una cuenta.</Empty>}
      </Card>
    </div>
  );
}
