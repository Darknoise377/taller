/** What people ask the assistant, in the store and in the shop's WhatsApp and Messenger. */
export type TalkChannel = 'whatsapp' | 'messenger' | 'web';
export type TalkState = 'sin-respuesta' | 'agotado' | 'pedido' | 'respondida';

export const CHANNELS: Record<TalkChannel, string> = { whatsapp: 'WhatsApp', messenger: 'Messenger', web: 'Tienda' };
export const channelOf = (phone: string | null): TalkChannel => !phone ? 'web' : phone.startsWith('messenger_') ? 'messenger' : 'whatsapp';
const GREETING = /^\W*(hola|buen[oa]s?( d[ií]as| tardes| noches)?|gracias|ok|s[ií]|no)*\W*$/i;

/** A message as it is kept. `profile` is not one: it is what the assistant writes down when it makes an order. */
export interface Said { id: number; role: string; content: string; metadata: unknown; createdAt: Date }
export interface TalkRow {
  id: number; channel: TalkChannel; who: string; /** To answer in WhatsApp. */ phone: string | null; state: TalkState; asked: string; time: string; count: number; /** The order that came out of it. */ order: number | null;
}
export interface Talk extends TalkRow { city: string | null; messages: { id: number; mine: boolean; text: string; time: string }[] }

/** «Listo, muchas gracias»: it closes what was already answered. */
const CLOSING = /^(listo|bueno|vale|dale|ok|okay|perfecto|entendido|super|súper|muchas|mil|muy|amable|gracias)$/i;
const closes = (text: string) => !text.includes('?') && (text.match(/\p{L}+/gu) ?? []).every((word) => CLOSING.test(word));
/** «Hola», «listo, gracias»: they say nothing about what is wanted. */
export const saysNothing = (text: string) => GREETING.test(text) || closes(text);
const FAILED = /tuve un problema|breve interrupci[oó]n en mi sistema/i;
const NONE_LEFT = /\bno (?:lo |la |los |las )?(?:tenemos|manejamos|hay)\b|\bagotad|\bsin (?:stock|existencias|unidades)\b/i;
const MINUTE = 60_000, RECENT_ORDER = 3 * 24 * 60 * MINUTE;
const spoken = (messages: Said[]) => messages.filter(({ role }) => role === 'user' || role === 'assistant');
const referenceOf = ({ metadata }: Said) => (metadata as { orderReference?: string } | null)?.orderReference;

/** How a conversation was left. `messages` go from the oldest. */
export function talkState(messages: Said[], now: number): TalkState {
  const said = spoken(messages), last = [...said].reverse().find(({ role, content }) => role !== 'user' || !closes(content)) ?? said[said.length - 1];
  if (!last) return 'respondida';
  if (last.role === 'user') return now - last.createdAt.getTime() > 3 * MINUTE ? 'sin-respuesta' : 'respondida';
  if (FAILED.test(last.content)) return 'sin-respuesta';
  if (messages.some((message) => message.role === 'profile' && referenceOf(message) && last.createdAt.getTime() - message.createdAt.getTime() < RECENT_ORDER)) return 'pedido';
  return NONE_LEFT.test(last.content) ? 'agotado' : 'respondida';
}

/** Somebody waits, and there is a way to answer. */
export const waiting = ({ state, channel }: Pick<TalkRow, 'state' | 'channel'>) => state === 'sin-respuesta' && channel !== 'web';

/** A phone as it is dialled here. */
export const phoneWords = (phone: string) => {
  const digits = phone.replace(/\D/g, ''), local = digits.replace(/^57(?=3\d{9}$)/, '');
  return /^3\d{9}$/.test(local) ? local.replace(/(\d{3})(\d{3})(\d{4})/, '$1 $2 $3') : `+${digits}`;
};

const profile = (messages: Said[]): { customerName?: string; city?: string } => {
  try { return JSON.parse([...messages].reverse().find(({ role }) => role === 'profile')?.content ?? '{}') ?? {}; } catch { return {}; }
};
export const cityOf = (messages: Said[]) => profile(messages).city?.trim() || null;

/** What the list says of a conversation. `orders`: the number of each order by its reference. */
export function asRow({ id, phone, messages }: { id: number; phone: string | null; messages: Said[] }, orders: Map<string, number>, now: number): TalkRow {
  const said = spoken(messages), questions = said.filter(({ role }) => role === 'user'), channel = channelOf(phone), number = channel === 'whatsapp' ? phone : null;
  const last = [...questions].reverse().find(({ content }) => !saysNothing(content)) ?? questions[questions.length - 1] ?? said[said.length - 1];
  const reference = [...messages].reverse().map(referenceOf).find(Boolean);
  return {
    id, channel, phone: number, who: profile(messages).customerName?.trim() || (number ? phoneWords(number) : channel === 'messenger' ? 'Cliente de Messenger' : 'Visitante de la tienda'),
    state: talkState(messages, now), asked: last?.content.replace(/\s+/g, ' ').trim().slice(0, 240) ?? '', time: (said[said.length - 1] ?? messages[messages.length - 1]).createdAt.toISOString(), count: said.length,
    order: reference ? orders.get(reference) ?? null : null,
  };
}

/** What to write to somebody who was left waiting, for them to know who writes and about what. */
export const answerTo = ({ asked }: Pick<TalkRow, 'asked'>) => `Hola, te escribo de Motoservicio A&R. ${saysNothing(asked) ? '¿En qué te puedo ayudar?' : `Preguntaste por esto: «${asked.slice(0, 160)}»`}`;

/** The references of the orders that a conversation made. */
export const references = (messages: Said[]) => messages.map(referenceOf).filter((reference): reference is string => !!reference);

export const TALK_VIEWS = [
  { id: 'todas', label: 'Todas', has: () => true, empty: 'Nadie le ha escrito al asistente en este tiempo' },
  { id: 'sin-respuesta', label: 'Sin respuesta', has: ({ state }: TalkRow) => state === 'sin-respuesta', empty: 'Todas tuvieron respuesta' },
  { id: 'agotado', label: 'Pidieron algo que no hay', has: ({ state }: TalkRow) => state === 'agotado', empty: 'A nadie le faltó lo que buscaba' },
  { id: 'pedido', label: 'Con pedido', has: ({ state }: TalkRow) => state === 'pedido', empty: 'Ninguna ha terminado en un pedido' },
] as const;
export const TALK_STATES: Record<TalkState, { label: string; tone: 'good' | 'warn' | 'bad' | 'calm' }> = {
  'sin-respuesta': { label: 'Sin respuesta', tone: 'bad' }, agotado: { label: 'No lo había', tone: 'warn' }, pedido: { label: 'Hizo un pedido', tone: 'good' }, respondida: { label: 'Respondida', tone: 'calm' },
};
