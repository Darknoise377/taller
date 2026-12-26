import test from 'node:test';
import assert from 'node:assert/strict';
import * as React from 'react';
import { renderToString } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { signAdminToken } from '../src/lib/auth/jwt';
import { COOKIE_NAME } from '../src/config/admin';
import { answerTo, asRow, phoneWords, talkState, waiting, type Said, type Talk, type TalkRow } from '../src/lib/panel/conversations';
import { periodOf } from '../src/lib/panel/period';

Object.assign(globalThis, { React });
const now = Date.parse('2026-12-25T15:00:00Z');
/** A conversation, from the oldest: who, what and how many minutes ago. */
const talk = (...said: [role: string, text: string, ago: number][]): Said[] => said.map(([role, content, ago], id) => ({ id, role, content, metadata: role === 'profile' ? { orderReference: 'AR-1' } : null, createdAt: new Date(now - ago * 60_000) }));
const PROFILE = JSON.stringify({ customerName: 'Camila Ríos', cedula: '1036', phone: '3101234567', city: 'Rionegro' });

test('se sabe qué conversación espera respuesta', () => {
  const state = (...said: Parameters<typeof talk>) => talkState(talk(...said), now);
  assert.equal(state(['user', '¿Tienen el disco de la NS?', 10]), 'sin-respuesta');
  // The assistant takes a moment to write.
  assert.equal(state(['user', '¿Tienen el disco de la NS?', 1]), 'respondida');
  assert.equal(state(['user', 'Hola', 30], ['assistant', 'Tuve un problema procesando tu mensaje. Por favor intenta de nuevo.', 29]), 'sin-respuesta');
  assert.equal(state(['user', '¿Tienen cadena?', 30], ['assistant', 'Por ahora no tenemos esa cadena.', 29]), 'agotado');
  assert.equal(state(['user', 'Lo quiero', 30], ['profile', PROFILE, 29], ['assistant', 'Listo, tu pedido quedó creado.', 28]), 'pedido');
  assert.equal(state(['profile', PROFILE, 90], ['assistant', 'Listo.', 88], ['user', '¿Ya salió mi pedido?', 20]), 'sin-respuesta');
  assert.equal(state(['user', '¿Abren hoy?', 30], ['assistant', 'Sí, hasta las 6.', 29]), 'respondida');
  // «Listo, gracias» ends a talk that had its answer, and only that one.
  assert.equal(state(['user', '¿Hacen contraentrega?', 30], ['assistant', 'Por ahora no.', 29], ['user', 'Listo, muchas gracias 👍', 28]), 'respondida');
  assert.equal(state(['user', '¿Tienen cadena?', 30], ['assistant', 'Por ahora no tenemos esa cadena.', 29], ['user', 'Ok', 28], ['user', 'Gracias', 27]), 'agotado');
  assert.equal(state(['user', '¿Tienen cadena?', 30], ['user', 'Gracias', 27]), 'sin-respuesta');
  assert.equal(state(['user', '¿Tienen cadena?', 30], ['assistant', 'Sí hay.', 29], ['user', '¿?', 28]), 'sin-respuesta');
  assert.equal(state(['user', 'Gracias', 27]), 'sin-respuesta');
  // Bought in the past, and came back with something else.
  assert.equal(state(['profile', PROFILE, 90_000], ['assistant', 'Listo.', 89_999], ['user', '¿Abren hoy?', 30], ['assistant', 'Sí, hasta las 6.', 29]), 'respondida');
});

test('de cada conversación se lee lo que pidió, no el saludo ni las gracias', () => {
  const row = asRow({ id: 4, phone: '573101234567', messages: talk(['user', 'Hola', 50], ['user', 'Necesito el kit de arrastre de la Boxer', 40], ['assistant', 'Sí hay.', 39], ['user', 'Gracias', 30], ['assistant', 'Con gusto.', 29]) }, new Map(), now);
  assert.deepEqual([row.asked, row.channel, row.who, row.phone, row.count], ['Necesito el kit de arrastre de la Boxer', 'whatsapp', '310 123 4567', '573101234567', 5]);
  const closed = asRow({ id: 4, phone: '573101234567', messages: talk(['user', '¿Tienen la cadena de la Boxer?', 40], ['assistant', 'Por ahora no tenemos esa cadena.', 39], ['user', 'Listo, muchas gracias 👍', 30]) }, new Map(), now);
  assert.equal(closed.asked, '¿Tienen la cadena de la Boxer?');
});

test('quien ya compró sale con su nombre y su pedido', () => {
  const row = asRow({ id: 4, phone: '573101234567', messages: talk(['user', 'Lo quiero', 30], ['profile', PROFILE, 29], ['assistant', 'Listo.', 28]) }, new Map([['AR-1', 17]]), now);
  assert.deepEqual([row.who, row.order, row.state], ['Camila Ríos', 17, 'pedido']);
});

test('en la página no queda a quién responderle', () => {
  const row = asRow({ id: 9, phone: null, messages: talk(['user', '¿Tienen llantas?', 30]) }, new Map(), now);
  assert.deepEqual([row.who, row.phone, row.state, waiting(row)], ['Visitante de la tienda', null, 'sin-respuesta', false]);
  assert.equal(waiting(asRow({ id: 9, phone: 'messenger_88', messages: talk(['user', '¿Tienen llantas?', 30]) }, new Map(), now)), true);
  assert.deepEqual([phoneWords('573015271104'), phoneWords('5215512345678')], ['301 527 1104', '+5215512345678']);
});

test('el mensaje para responder recuerda qué había pedido', () => {
  const row = asRow({ id: 4, phone: '573101234567', messages: talk(['user', '¿Tienen el disco de la NS?', 30]) }, new Map(), now);
  assert.equal(answerTo(row), 'Hola, te escribo de Motoservicio A&R. Preguntaste por esto: «¿Tienen el disco de la NS?»');
  for (const asked of ['Hola', 'Listo, gracias']) assert.equal(answerTo({ ...row, asked }), 'Hola, te escribo de Motoservicio A&R. ¿En qué te puedo ayudar?');
});

/** The database of the shop, with who wrote for the first time in January and came back today. */
const asked: Record<string, unknown>[] = [];
const sessions = [{ id: 1, phone: '573101234567', userId: null, createdAt: new Date('2026-01-10T12:00:00Z'), messages: talk(['user', '¿Tienen el disco de la NS 200?', 600_000], ['assistant', 'Sí.', 599_999], ['user', '¿Y las pastillas?', 45]) }];
Object.assign(globalThis, { prisma: {
  chatSession: { findMany: async (query: Record<string, unknown>) => { asked.push(query); return sessions; }, findUnique: async ({ where }: { where: { id: number } }) => { const found = sessions.find(({ id }) => id === where.id); return found ? { ...found, messages: [...found.messages].reverse() } : null; } },
  order: { findMany: async () => [] },
} });
const call = async (url: string, role: 'ADMIN' | 'VENDEDOR' = 'ADMIN') => {
  const { NextRequest } = await import('next/server');
  return new NextRequest(`https://tienda.test${url}`, { headers: { cookie: `${COOKIE_NAME}=${await signAdminToken({ email: 'qa@tienda.test', userId: 'qa', role })}` } });
};

// It only showed the people whose first message was recent: in WhatsApp that is written once in a lifetime.
test('aparece quien escribió hoy aunque su primer mensaje sea viejo', async () => {
  const { GET } = await import('../src/app/api/admin/chat-analytics/route');
  const answer = await (await GET(await call('/api/admin/chat-analytics?dias=30'))).json() as { rows: TalkRow[] };
  assert.equal(answer.rows[0].asked, '¿Y las pastillas?');
  assert.match(JSON.stringify(asked[0].where), /messages.*some.*createdAt/);
  const { messages: { some: { createdAt } } } = asked[0].where as { messages: { some: { createdAt: { gte: Date } } } };
  assert.equal(createdAt.gte.getTime(), periodOf(30, Date.now()).start, 'los mismos 30 días que cuenta Estadísticas');
  assert.equal((await GET(await call('/api/admin/chat-analytics', 'VENDEDOR'))).status, 403);
});

test('el chat completo se pide al abrirlo, sin la cédula ni lo que guarda el sistema', async () => {
  const { GET } = await import('../src/app/api/admin/chat-analytics/[id]/route');
  const open = async (id: string) => GET(await call(`/api/admin/chat-analytics/${id}`), { params: Promise.resolve({ id }) });
  sessions[0].messages.push(...talk(['profile', PROFILE, 1]));
  const answer = await (await open('1')).json() as Talk;
  assert.deepEqual(answer.messages.map(({ mine, text }) => [mine, text]), [[false, '¿Tienen el disco de la NS 200?'], [true, 'Sí.'], [false, '¿Y las pastillas?']]);
  assert.doesNotMatch(JSON.stringify(answer), /1036/);
  assert.equal((await open('77')).status, 404);
});

const router = { push() {}, replace() {}, refresh() {}, prefetch() {}, back() {}, forward() {} };
const show = (element: React.ReactElement) => renderToString(React.createElement(AppRouterContext.Provider, { value: router as never }, element)).replace(/<!-- -->/g, '');

test('la lista dice quién escribió, qué pidió y cómo quedó', async () => {
  const { default: TalkList } = await import('../src/app/admin/chat-analytics/TalkList');
  const row = asRow({ id: 4, phone: '573101234567', messages: talk(['user', '¿Tienen el disco de la NS?', 30]) }, new Map(), now);
  const html = show(React.createElement(TalkList, { rows: [row, { ...row, id: 5, state: 'pedido', order: 17 }], view: 'todas', search: '', now, onOpen() {} }));
  assert.match(html, /310 123 4567[^]*WhatsApp, hoy[^]*¿Tienen el disco de la NS\?[^]*Sin respuesta[^]*Hizo un pedido/);
  assert.match(show(React.createElement(TalkList, { rows: [], view: 'sin-respuesta', search: '', now, onOpen() {} })), /Todas tuvieron respuesta/);
  assert.match(show(React.createElement(TalkList, { rows: [], view: 'todas', search: 'llanta', now, onOpen() {} })), /Nadie ha escrito sobre «llanta»/);
});

test('desde el chat se le puede escribir a quien quedó esperando', async () => {
  const { default: TalkView } = await import('../src/app/admin/chat-analytics/TalkView');
  const row = asRow({ id: 4, phone: '573101234567', messages: talk(['user', '¿Tienen el disco?', 30]) }, new Map(), now);
  const html = show(React.createElement(TalkView, { talk: { ...row, city: null, messages: [{ id: 1, mine: false, text: 'Mira **este disco**: https://tienda.test/x.', time: new Date(now).toISOString() }] }, now }));
  assert.match(html, /href="https:\/\/wa\.me\/573101234567\?text=Hola/);
  assert.match(html, /Mira <strong>este disco<\/strong>: <a [^>]*href="https:\/\/tienda\.test\/x"[^>]*>[^<]*<\/a>\./);
  const web = show(React.createElement(TalkView, { talk: { ...row, channel: 'web', phone: null, city: null, messages: [] }, now }));
  assert.doesNotMatch(web, /wa\.me/);
});
