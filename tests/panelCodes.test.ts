import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { Prisma } from '@prisma/client';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { ASSISTANT, codeState, codeWords, endOfDay, lastDay, readCode, readSeller, usedWords, type PanelCode, type PanelSeller } from '../src/lib/panel/codes';

Object.assign(globalThis, { React });
const now = Date.parse('2026-12-25T15:00:00Z');
const code = (more: Partial<PanelCode> = {}): PanelCode => ({ id: 'c1', code: 'MOTO10', description: 'Cliente nuevo', discount: 10, isActive: true, expiresAt: null, appliesTo: 'ALL', targetCategories: [], targetProductIds: [], orders: 0, ...more });
const seller = (more: Partial<PanelSeller> = {}): PanelSeller => ({ id: 's1', name: 'Ana', code: 'ANA', orders: 2, total: 45_000, ...more });

test('un código vencido o apagado no parece que sirva', () => {
  const state = (more: Partial<PanelCode>) => codeState(code(more), now).label;
  assert.deepEqual([state({}), state({ expiresAt: '2027-01-01T04:59:59.999Z' }), state({ expiresAt: '2026-12-21T04:59:59.999Z' }), state({ isActive: false })], ['Sirve', 'Sirve hasta el 31 de diciembre', 'Venció el 20 de diciembre', 'Apagado']);
});

test('el último día de un código vale completo en Colombia', () => {
  assert.equal(endOfDay('2026-12-31'), '2027-01-01T04:59:59.999Z');
  assert.equal(lastDay('2027-01-01T04:59:59.999Z'), '2026-12-31');
  assert.deepEqual([endOfDay(''), lastDay(null)], [null, '']);
});

test('se dice cuánto descuenta, en qué y cuánto se ha usado', () => {
  assert.equal(codeWords(code()), '10 % menos en toda la compra');
  assert.equal(codeWords(code({ appliesTo: 'CATEGORY', targetCategories: ['frenos'] })), '10 % menos en Frenos');
  assert.equal(codeWords(code({ appliesTo: 'PRODUCT', targetProductIds: ['a', 'b'] })), '10 % menos en 2 repuestos');
  const plain = (text: string) => text.replace(/\u00a0/g, ' ');
  assert.equal(plain(usedWords({ orders: 0 })), 'Todavía no se ha usado');
  assert.equal(plain(usedWords({ orders: 1, total: 45_000 })), '1 pedido pagado por $ 45.000');
  // Who only sells does not see the money of the shop.
  assert.equal(plain(usedWords({ orders: 3 })), '3 pedidos pagados');
});

test('un código se guarda como lo escribiría cualquiera, y dice qué le falta', () => {
  const says = (more: object) => { const answer = readCode({ ...code(), ...more }); return 'error' in answer ? answer.error : answer.data; };
  assert.equal(says({ code: 'a b' }), 'El código lleva de 3 a 30 letras o números, sin espacios.');
  assert.equal(says({ discount: 101 }), 'El descuento va de 1 a 90 %.');
  assert.equal(says({ appliesTo: 'PRODUCT', targetProductIds: [] }), 'Elige al menos un repuesto.');
  assert.equal(says({ appliesTo: 'CATEGORY', targetCategories: ['nada'] }), 'Elige al menos una categoría.');
  assert.equal(says({ expiresAt: 'mañana' }), 'Revisa el último día.');
  assert.deepEqual(says({ code: ' moto10 ', expiresAt: '2027-01-01T04:59:59.999Z', targetProductIds: ['sobra'] }), { code: 'MOTO10', description: 'Cliente nuevo', discount: 10, isActive: true, expiresAt: new Date('2027-01-01T04:59:59.999Z'), appliesTo: 'ALL', targetCategories: [], targetProductIds: [] });
  assert.deepEqual(readSeller({ name: ' Ana ', code: 'ana' }), { data: { name: 'Ana', code: 'ANA' } });
  assert.deepEqual(readSeller({ name: '', code: 'ana' }), { error: 'Escribe el nombre del vendedor.' });
});

/** The database of the shop, with one code and two sellers. The routes keep the first one that they see. */
const wrote: Record<string, unknown>[] = [];
{
  const saved = { ...code(), mode: 'FIXED_PRICE', targetPrice: 5 }, sellers = [{ id: 's1', name: 'Ana', code: 'ANA' }, { id: 'robot', name: 'Asistente', code: ASSISTANT }];
  Object.assign(globalThis, { prisma: {
    order: { groupBy: async ({ by }: { by: string[] }) => by[0] === 'sellerId' ? [{ sellerId: 's1', _count: 2, _sum: { total: 50_000, shippingCost: 5_000 } }] : [{ promoCodeApplied: 'MOTO10', _count: 1, _sum: { total: 9_000, shippingCost: null } }] },
    promotion: {
      findMany: async () => [saved],
      findUnique: async ({ where }: { where: { id?: string; code?: string } }) => where.id === 'c1' || where.code === 'MOTO10' ? saved : null,
      create: async ({ data }: { data: { code: string } }) => { if (data.code === 'MOTO10') throw new Prisma.PrismaClientKnownRequestError('repetido', { code: 'P2002', clientVersion: '6' }); wrote.push(data); return { id: 'nuevo', ...data }; },
      update: async ({ data }: { data: object }) => { wrote.push(data as Record<string, unknown>); return { ...saved, ...data }; },
    },
    seller: {
      findMany: async () => sellers,
      findUnique: async ({ where }: { where: { id?: string; code?: string } }) => sellers.find(({ id, code }) => id === where.id || code === where.code) ?? null,
      update: async ({ data }: { data: object }) => { wrote.push(data as Record<string, unknown>); return { ...sellers[0], ...data }; },
      delete: async ({ where }: { where: object }) => { wrote.push(where as Record<string, unknown>); },
    },
  } });
}
test.beforeEach(() => { wrote.length = 0; });
const read = async (response: Response) => ({ status: response.status, ...await response.json() });

test('dos códigos no pueden llamarse igual, tampoco uno de descuento y uno de vendedor', async () => {
  const { saveCode, saveSeller } = await import('../src/app/api/codes/save');
  assert.deepEqual(await read(await saveCode(undefined, code())), { status: 409, error: 'Ya hay un código «MOTO10». Escribe otro.' });
  assert.deepEqual(await read(await saveCode(undefined, code({ code: 'ana' }))), { status: 409, error: '«ANA» ya es el código de un vendedor. Escribe otro.' });
  assert.deepEqual(await read(await saveSeller('s1', { name: 'Ana', code: 'moto10' })), { status: 409, error: '«MOTO10» ya es un código de descuento. Escribe otro.' });
  assert.deepEqual(wrote, []);
});

test('apagar un código conserva lo demás', async () => {
  const { saveCode } = await import('../src/app/api/codes/save');
  assert.equal((await saveCode('c1', { isActive: false })).status, 200);
  assert.deepEqual([wrote[0].isActive, wrote[0].code, wrote[0].discount], [false, 'MOTO10', 10]);
});

test('el código con el que vende el asistente no se cambia ni se borra', async () => {
  const { saveSeller, removeSeller } = await import('../src/app/api/codes/save');
  assert.deepEqual(await read(await saveSeller('robot', { code: 'OTRO' })), { status: 409, error: 'Con ese código se anotan las ventas del asistente. Puedes cambiarle el nombre, no el código.' });
  assert.deepEqual(await read(await removeSeller('robot')), { status: 409, error: 'Con ese código se anotan las ventas del asistente. No se puede eliminar.' });
  assert.deepEqual(wrote, []);
  assert.equal((await saveSeller('robot', { name: 'Mecha' })).status, 200);
});

test('quien solo vende ve sus pedidos, no el dinero de la tienda', async () => {
  const { GET } = await import('../src/app/api/codes/route'), { signAdminToken } = await import('../src/lib/auth/jwt'), { COOKIE_NAME } = await import('../src/config/admin');
  const ask = async (role: 'ADMIN' | 'VENDEDOR') => {
    const response = await GET(new Request('https://tienda.test/api/codes', { headers: { cookie: `${COOKIE_NAME}=${await signAdminToken({ email: 'qa@tienda.test', userId: 'qa', role })}` } }));
    return await response.json() as { promotions: PanelCode[]; sellers: PanelSeller[] };
  };
  const admin = await ask('ADMIN'), clerk = await ask('VENDEDOR');
  assert.deepEqual([admin.promotions[0].total, admin.sellers[0].total, admin.sellers[1].orders], [9_000, 45_000, 0]);
  assert.deepEqual([clerk.sellers[0].orders, 'total' in clerk.sellers[0], 'total' in clerk.promotions[0]], [2, false, false]);
  assert.equal((await GET(new Request('https://tienda.test/api/codes'))).status, 401);
});

const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
const show = (element: React.ReactElement) => renderToString(React.createElement(AppRouterContext.Provider, { value: router as never }, element)).replace(/<!-- -->/g, '').replace(/\u00a0/g, ' ');

test('quien no puede cambiar los códigos los ve sin botones que después fallan', async () => {
  const { default: CodeLists } = await import('../src/app/admin/codes/CodeLists');
  const view = (canEdit: boolean) => show(React.createElement(CodeLists, { data: { promotions: [code({ orders: 3 })], sellers: [seller(), seller({ id: 'robot', code: ASSISTANT, name: 'Asistente' })] }, now, canEdit, onOpen() {} }));
  const owner = view(true), clerk = view(false);
  assert.match(owner.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' '), /Códigos de descuento.*?Nuevo código.*?MOTO10.*?Sirve.*?10 % menos en toda la compra.*?Vendedores.*?Nuevo vendedor.*?Ana.*?2 pedidos pagados por \$ 45\.000/);
  assert.equal((clerk.match(/<button/g) ?? []).length, 0);
  assert.match(clerk, /administrador principal/);
});
