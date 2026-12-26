import type { ReactNode } from 'react';
import Link from 'next/link';
import { MessageCircle } from 'lucide-react';
import { answerTo, CHANNELS, TALK_STATES, type Talk } from '@/lib/panel/conversations';
import { chatWith } from '@/lib/panel/orders';
import { dayWords, hourWords } from '@/lib/panel/period';
import { LINK, Pill, PRIMARY } from '../ui/kit';

/** What was written, with its addresses and its bold words. */
function Words({ text }: { text: string }): ReactNode {
  return text.split(/(https?:\/\/[^\s)>\]]*[^\s)>\].,;:!?]|\*\*[^*]+\*\*)/g).map((part, index) => /^https?:/.test(part) ? <a key={index} href={part} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2">{part}</a>
    : part.startsWith('**') ? <strong key={index}>{part.slice(2, -2)}</strong> : part);
}

/** A whole conversation, and how to answer the person. */
export default function TalkView({ talk, now }: { talk: Talk; now: number }) {
  const { label, tone } = TALK_STATES[talk.state];
  return (
    <>
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 pb-3 text-sm text-(--soft)">
        <Pill tone={tone}>{label}</Pill><span>{[CHANNELS[talk.channel], talk.city].filter(Boolean).join(', ')}</span>
        {talk.order && <Link href={`/admin/orders?pedido=${talk.order}`} className={LINK}>Ver el pedido {talk.order}</Link>}
      </p>
      <ol className="grid grow content-start gap-2 pb-4">
        {talk.messages.map(({ id, mine, text, time }, index) => {
          const at = Date.parse(time), day = dayWords(at, now), before = talk.messages[index - 1];
          return (
            <li key={id} className="grid">
              {(!before || dayWords(Date.parse(before.time), now) !== day) && <p className="my-2 text-center text-xs text-(--soft)">{day[0].toUpperCase()}{day.slice(1)}</p>}
              <div className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-sm ${mine ? 'justify-self-end rounded-br-md bg-(--brand) text-white' : 'justify-self-start rounded-bl-md bg-(--faint)'}`}>
                <span className="sr-only">{mine ? 'El asistente: ' : `${talk.who}: `}</span>
                <span className="whitespace-pre-wrap [overflow-wrap:anywhere]"><Words text={text} /></span>
                <time dateTime={time} className={`mt-1 block text-xs ${mine ? 'text-white/80' : 'text-(--soft)'}`}>{hourWords(at)}</time>
              </div>
            </li>
          );
        })}
      </ol>
      <div className="sticky bottom-0 -mx-4 border-t border-(--line) bg-inherit px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] text-sm text-(--soft)">
        {talk.phone ? <a href={chatWith(talk.phone, answerTo(talk))} target="_blank" rel="noopener" className={`${PRIMARY} w-full`}><MessageCircle aria-hidden="true" className="size-4" />Escribirle por WhatsApp</a>
          : talk.channel === 'messenger' ? 'Respóndele desde los mensajes de tu página de Facebook.'
            : talk.order ? 'Su celular está en el pedido.' : 'Escribió desde la tienda y no dejó su número, así que no hay cómo responderle.'}
      </div>
    </>
  );
}
