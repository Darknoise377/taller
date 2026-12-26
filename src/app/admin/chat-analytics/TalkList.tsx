import { CHANNELS, TALK_STATES, TALK_VIEWS, type TalkRow } from '@/lib/panel/conversations';
import { timeWords } from '@/lib/panel/period';
import { Empty, FOCUS, Pill } from '../ui/kit';

/** The conversations of a view, the last one first. */
export default function TalkList({ rows, view, search, now, onOpen }: { rows: TalkRow[]; view: (typeof TALK_VIEWS)[number]['id']; search: string; now: number; onOpen: (id: number) => void }) {
  if (!rows.length && search) return <Empty title={`Nadie ha escrito sobre «${search}»`}>Prueba con otra palabra, con un número de celular o con un período más largo.</Empty>;
  if (!rows.length) return <Empty title={TALK_VIEWS.find(({ id }) => id === view)!.empty}>{view === 'todas' && 'Cuando alguien le escriba, aquí lees lo que preguntó y lo que le contestó.'}</Empty>;
  return (
    <ul className="divide-y divide-(--line) overflow-hidden rounded-2xl border border-(--line) bg-(--card)">
      {rows.map((row) => {
        const { label, tone } = TALK_STATES[row.state], time = Date.parse(row.time);
        return (
          <li key={row.id}>
            <button type="button" onClick={() => onOpen(row.id)}
              className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 gap-y-1 px-4 py-3.5 text-left text-sm transition-colors hover:bg-(--faint) md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_9rem] ${FOCUS} focus-visible:ring-inset`}>
              <span className="min-w-0"><span className="block truncate font-semibold">{row.who}</span> <span className="block text-(--soft)">{CHANNELS[row.channel]}, {timeWords(time, now)}</span></span>{' '}
              <span className="order-2 col-span-2 line-clamp-2 min-w-0 [overflow-wrap:anywhere] md:order-none md:col-span-1">{row.asked}</span>{' '}
              <span className="text-right"><Pill tone={tone}>{label}</Pill></span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
