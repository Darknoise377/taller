import { DAY, localDay } from '@/lib/meli/analytics';

export const PERIODS = [{ days: 7, label: '7 días' }, { days: 30, label: '30 días' }, { days: 90, label: '90 días' }, { days: 365, label: '12 meses' }] as const;
export type PeriodDays = (typeof PERIODS)[number]['days'];

/** One bar of a chart: a day, a week or a month. `label` goes under it and `title` says it whole. */
export interface Slice { start: number; end: number; label: string; title: string }
export interface Period { days: PeriodDays; start: number; end: number; previousStart: number; previousEnd: number; slices: Slice[]; text: string; before: string }

const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const BOGOTA = 5 * 3_600_000;
/** A moment as its clock reads in Bogotá, through the UTC methods. */
const clock = (time: number) => new Date(time - BOGOTA);
const monthName = (time: number) => MONTHS[clock(time).getUTCMonth()];
const monthStart = (time: number, back = 0) => Date.UTC(clock(time).getUTCFullYear(), clock(time).getUTCMonth() - back, 1) + BOGOTA;

export const dayName = (time: number) => `${clock(time).getUTCDate()} de ${monthName(time)}`;
/** «24 a 26 de diciembre», or only the day when both are the same. */
export const daysName = (from: number, to: number) => dayName(from) === dayName(to) ? dayName(from) : `${monthName(from) === monthName(to) ? clock(from).getUTCDate() : dayName(from)} a ${dayName(to)}`;
/** «del 24 al 26 de diciembre», for the middle of a sentence. */
export const spanWords = (from: number, to: number) => dayName(from) === dayName(to) ? `el ${dayName(from)}` : `del ${monthName(from) === monthName(to) ? clock(from).getUTCDate() : dayName(from)} al ${dayName(to)}`;
const NEAR: Record<number, string> = { [-1]: 'mañana', 0: 'hoy', 1: 'ayer' };
const near = (time: number, now: number) => NEAR[(localDay(now) - localDay(time)) / DAY];
const yearOf = (time: number) => clock(time).getUTCFullYear();
/** «hoy», «ayer», «15 de diciembre», and its year only when it is another one. */
export const dayWords = (time: number, now: number) => near(time, now) ?? `${dayName(time)}${yearOf(time) === yearOf(now) ? '' : ` de ${yearOf(time)}`}`;
/** «Viernes 25 de diciembre». */
export const wholeDay = (time: number) => `${['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'][clock(time).getUTCDay()]} ${dayName(time)}`;
/** «10:05 a. m.», in one piece: it does not break at the end of a line. */
export const hourWords = (time: number) => `${clock(time).getUTCHours() % 12 || 12}:${String(clock(time).getUTCMinutes()).padStart(2, '0')}\u00a0${clock(time).getUTCHours() < 12 ? 'a' : 'p'}.\u00a0m.`;
/** «ayer a las 4:07 p. m.», «15 de diciembre a la 1:30 p. m.», to go under a name. */
export const timeWords = (time: number, now: number) => `${dayWords(time, now)} a la${clock(time).getUTCHours() % 12 === 1 ? '' : 's'} ${hourWords(time)}`;
/** The same in the middle of a sentence: «el 15 de diciembre a la 1:30 p. m.». */
export const momentWords = (time: number, now: number) => `${near(time, now) ? '' : 'el '}${timeWords(time, now)}`;
/** Closes a sentence once: «4:07 p. m.» already ends with its point. */
export const sentence = (text: string) => text.endsWith('.') ? text : `${text}.`;
/** Several notes, one after another. */
export const sentences = (notes: string[]): string => notes.map(sentence).join(' ');
/** «2026-12» as «diciembre de 2026». */
export const monthWords = (month: string) => `${MONTHS[Number(month.slice(5)) - 1]} de ${month.slice(0, 4)}`;
const shortDay = (time: number) => `${clock(time).getUTCDate()} ${monthName(time).slice(0, 3)}`;

/** With few sales a month, three months say more than one. */
export const readDays = (value: unknown): PeriodDays => PERIODS.find(({ days }) => String(days) === String(value))?.days ?? 90;

export const lastMonths = (count: number, now: number): Slice[] => Array.from({ length: count }, (_, index) => {
  const start = monthStart(now, count - 1 - index), end = monthStart(now, count - 2 - index) - 1;
  return { start, end, label: monthName(start).slice(0, 3), title: `${monthName(start)} de ${clock(start).getUTCFullYear()}` };
});

function days(start: number, now: number): Slice[] {
  return Array.from({ length: (localDay(now) - start) / DAY + 1 }, (_, index) => {
    const from = start + index * DAY;
    return { start: from, end: from + DAY - 1, label: shortDay(from), title: dayName(from) };
  });
}

/** Weeks that end today. The first one keeps what is left of the period. */
function weeks(start: number, now: number): Slice[] {
  const found: Slice[] = [];
  for (let end = localDay(now) + DAY; end > start; end -= 7 * DAY) {
    const from = Math.max(start, end - 7 * DAY), last = end - DAY;
    found.unshift({ start: from, end: end - 1, label: shortDay(from), title: daysName(from, last) });
  }
  return found;
}

export function periodOf(length: PeriodDays, now: number): Period {
  const year = length === 365;
  const start = year ? monthStart(now, 11) : localDay(now) - (length - 1) * DAY;
  const previousStart = year ? monthStart(now, 23) : start - length * DAY;
  const name = year ? '12 meses' : `${length} días`;
  return {
    days: length, start, end: now, previousStart, previousEnd: now - (start - previousStart),
    slices: year ? lastMonths(12, now) : length === 90 ? weeks(start, now) : days(start, now),
    text: `últimos ${name}`, before: `los ${name} anteriores`,
  };
}

/** The three months that say what sells and what does not, the same days in every screen: ninety, today included. */
export const quarterStart = (now: number) => periodOf(90, now).start;

/** This month until now, against the same days of the last one. */
export function monthOf(now: number) {
  const start = monthStart(now), previousStart = monthStart(now, 1);
  return { start, end: now, previousStart, previousEnd: Math.min(previousStart + now - start, start - 1), name: monthName(start), previousName: monthName(previousStart) };
}
