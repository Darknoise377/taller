import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { Prisma } from '@prisma/client';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { auditWords } from '../src/lib/panel/audit';
import { readUser, type PanelUser } from '../src/lib/panel/users';

Object.assign(globalThis, { React });
type Row = { id: string; email: string; name: string | null; role: string; password: string; createdAt: Date; _count: { orders: number } };
const row = (id: string, role: string, more: Partial<Row> = {}): Row => ({ id, role, email: `${id}@tienda.test`, name: id, password: 'x', createdAt: new Date('2026-10-01T00:00:00Z'), _count: { orders: 0 }, ...more });
let people: Row[] = [];
const log: { reason?: string; metadata?: Record<string, unknown> }[] = [];
test.beforeEach(() => { log.length = 0; people = [row('duena', 'SUPERADMIN'), row('ana', 'ADMIN'), row('luis', 'CUSTOMER', { _count: { orders: 2 } })]; });

// The routes keep the first database that they see.
const find = ({ id, email }: { id?: string; email?: string }) => people.find((person) => person.id === id || person.email === email) ?? null;
const free = (data: Partial<Row>, id?: string) => { if (data.email && people.some((person) => person.email === data.email && person.id !== id)) throw new Prisma.PrismaClientKnownRequestError('repetido', { code: 'P2002', clientVersion: '6' }); };
Object.assign(globalThis, { prisma: {
  user: {
    findMany: async () => people,
    findUnique: async ({ where }: { where: { id?: string; email?: string } }) => find(where),
    create: async ({ data }: { data: Partial<Row> }) => { free(data); return { ...row('nueva', 'VENDEDOR'), ...data }; },
    update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => { free(data, where.id); return Object.assign(find(where)!, JSON.parse(JSON.stringify(data))); },
    delete: async ({ where }: { where: { id: string } }) => { people = people.filter(({ id }) => id !== where.id); },
  },
  securityAuditLog: { create: async ({ data }: { data: (typeof log)[number] }) => { log.push(data); } },
} });

async function call(method: 'GET' | 'POST' | 'PUT' | 'DELETE', id?: string, body?: object, role: 'SUPERADMIN' | 'ADMIN' = 'SUPERADMIN') {
  const { signAdminToken } = await import('../src/lib/auth/jwt'), { COOKIE_NAME } = await import('../src/config/admin');
  const request = new Request(`https://tienda.test/api/users/${id ?? ''}`, { method, headers: { cookie: `${COOKIE_NAME}=${await signAdminToken({ email: 'duena@tienda.test', userId: 'duena', role })}` }, body: body && JSON.stringify(body) });
  const all = await import('../src/app/api/users/route'), one = await import('../src/app/api/users/[id]/route');
  const response = id ? await one[method as 'PUT' | 'DELETE'](request, { params: Promise.resolve({ id }) }) : await all[method as 'GET' | 'POST'](request);
  return { status: response.status, body: await response.json() };
}

test('la lista dice quién es cada uno y cuántos pedidos tiene, nunca la contraseña', async () => {
  const { status, body } = await call('GET');
  assert.equal(status, 200);
  assert.deepEqual(body[2], { id: 'luis', email: 'luis@tienda.test', name: 'luis', role: 'CUSTOMER', createdAt: '2026-10-01T00:00:00.000Z', orders: 2 });
  assert.doesNotMatch(JSON.stringify(body), /password/);
  assert.equal((await call('GET', undefined, undefined, 'ADMIN')).status, 403);
});

test('un usuario nuevo puede entrar aunque su correo se escriba con mayúsculas', async () => {
  const { status, body } = await call('POST', undefined, { email: ' Maria@Tienda.test ', name: 'María', password: 'secreta-123', role: 'VENDEDOR' });
  assert.deepEqual([status, body.email, 'password' in body], [201, 'maria@tienda.test', false]);
  assert.equal(log[0].reason, 'Created user');
});

test('dice qué le falta a un usuario antes de guardarlo', () => {
  const says = (more: object, isNew = true) => { const read = readUser({ email: 'a@b.co', name: 'Ana', password: 'secreta-123', role: 'ADMIN', ...more }, isNew); return 'error' in read ? read.error : 'bien'; };
  assert.deepEqual([says({}), says({ email: 'ana' }), says({ name: ' ' }), says({ password: 'corta' }), says({ password: '' }), says({ password: '' }, false), says({ role: 'JEFE' })],
    ['bien', 'Revisa el correo.', 'Escribe el nombre.', 'La contraseña lleva 8 letras o números, o más.', 'La contraseña lleva 8 letras o números, o más.', 'bien', 'Elige qué puede hacer.']);
});

test('un correo repetido se dice con palabras', async () => {
  assert.deepEqual(await call('PUT', 'ana', { email: 'luis@tienda.test' }), { status: 409, body: { error: 'Ya hay una cuenta con ese correo.' } });
});

test('nadie se quita a sí mismo la llave de la tienda', async () => {
  assert.deepEqual(await call('PUT', 'duena', { role: 'VENDEDOR' }), { status: 409, body: { error: 'No puedes cambiar tu propio permiso. Pídeselo a otro administrador principal.' } });
  assert.deepEqual(await call('DELETE', 'duena'), { status: 409, body: { error: 'No puedes eliminar tu propia cuenta.' } });
  assert.equal((await call('PUT', 'duena', { name: 'La dueña' })).status, 200);
});

test('al eliminar a alguien queda escrito quién era', async () => {
  assert.equal((await call('DELETE', 'ana')).status, 200);
  assert.deepEqual([people.length, log[0].reason, log[0].metadata], [2, 'Deleted user', { targetUserId: 'ana', targetName: 'ana', targetEmail: 'ana@tienda.test' }]);
});

test('quien ya no está, o cambió de permiso, no sigue adentro con su sesión de antes', async () => {
  const { signAdminToken } = await import('../src/lib/auth/jwt'), { whoIs } = await import('../src/app/api/admin/me/session');
  const token = (userId: string, role: 'ADMIN' | 'SUPERADMIN' | 'VENDEDOR') => signAdminToken({ email: `${userId}@tienda.test`, userId, role });
  assert.equal(await whoIs(await token('fantasma', 'ADMIN')), null);
  assert.equal(await whoIs(await token('luis', 'ADMIN')), null, 'ahora solo es cliente');
  const same = await whoIs(await token('ana', 'ADMIN')), less = await whoIs(await token('ana', 'SUPERADMIN'));
  assert.deepEqual([same?.user.role, same?.renewed], ['ADMIN', undefined]);
  assert.equal(less?.user.role, 'ADMIN');
  assert.match(less?.renewed ?? '', /^ey/, 'su sesión pasa a decir lo que hoy puede hacer');
});

test('el registro cuenta lo que pasó en palabras', () => {
  const words = (reason: string, metadata?: object) => auditWords({ reason, metadata, path: '/api/x', method: 'PUT', action: 'SENSITIVE_ACTION' });
  assert.deepEqual(words('Created user', { targetName: 'Ana', targetRole: 'ADMIN' }), { text: 'Creó a Ana como administrador' });
  assert.deepEqual(words('Created user', { targetUserId: 'x', targetRole: 'VENDEDOR' }), { text: 'Creó un usuario como vendedor' });
  assert.deepEqual(words('Deleted user', { targetEmail: 'ana@tienda.test' }), { text: 'Eliminó a ana@tienda.test' });
  assert.deepEqual(words('Updated order', { orderId: 7, status: 'SHIPPED' }), { text: 'Cambió un pedido, que quedó enviado', href: '/admin/orders?pedido=7' });
  assert.deepEqual(words('Deleted order', { referenceCode: 'AR-1' }), { text: 'Eliminó el pedido AR-1' });
  assert.deepEqual(words('Algo nuevo'), { text: 'Algo nuevo' });
});

const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
const show = (element: React.ReactElement) => renderToString(React.createElement(AppRouterContext.Provider, { value: router as never }, element)).replace(/<!-- -->/g, '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');

test('quienes entran al panel van aparte de los clientes, y cada permiso dice qué permite', async () => {
  const { default: UserList } = await import('../src/app/admin/users/UserList');
  const users: PanelUser[] = [
    { id: 'duena', email: 'duena@tienda.test', name: 'Dora', role: 'SUPERADMIN', createdAt: '2026-10-01T00:00:00Z', orders: 0 },
    { id: 'luis', email: 'luis@tienda.test', name: null, role: 'CUSTOMER', createdAt: '2026-10-01T00:00:00Z', orders: 2 },
  ];
  assert.match(show(React.createElement(UserList, { users, me: 'duena', onOpen() {} })), /Entran al panel.*?Dora \(tú\).*?Administrador principal.*?Clientes con cuenta.*?luis@tienda\.test.*?2 pedidos/);
});
