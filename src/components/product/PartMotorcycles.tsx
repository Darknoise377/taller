import type { PartFit } from '@/lib/catalog/partFit';
import { whatsapp } from '@/lib/store/contact';

const FIRST = 8;
const CHIP = 'rounded-lg border border-[#0A2A66]/15 bg-white px-2.5 py-1 text-sm font-semibold text-[#0A2A66] dark:border-white/15 dark:bg-slate-900 dark:text-slate-100';

/** The motorcycles that a part fits. Some entries of the panel are a whole sentence: they go under the short ones. */
export default function PartMotorcycles({ fit, question }: { fit: PartFit; question: string }) {
  const names = [...fit.motorcycles, ...fit.universal];
  const short = names.filter((name) => name.length <= 40);
  const long = names.filter((name) => name.length > 40);
  const chips = (list: string[]) => <ul className="mt-2.5 flex flex-wrap gap-1.5">{list.map((name) => <li key={name} className={CHIP}>{name}</li>)}</ul>;

  return (
    <section aria-labelledby="motos" className="rounded-2xl bg-[#0A2A66]/[0.05] p-4 dark:bg-white/[0.06]">
      <h2 id="motos" className="font-bold text-slate-900 dark:text-white">{names.length ? 'Motos a las que les sirve' : '¿Le sirve a tu moto?'}</h2>
      {short.length > 0 && chips(short.slice(0, FIRST))}
      {short.length > FIRST && (
        <details className="mt-2">
          <summary className="cursor-pointer py-1 text-sm font-semibold text-[#2E5FA7] dark:text-[#8FB6EA]">Ver las otras {short.length - FIRST} motos</summary>
          {chips(short.slice(FIRST))}
        </details>
      )}
      {long.map((name) => <p key={name} className="mt-2 text-sm text-slate-700 dark:text-slate-300">{name}</p>)}
      <p className="mt-3 text-sm text-slate-700 dark:text-slate-300">Escríbenos el modelo y el año de tu moto, y te confirmamos si le sirve antes de que pagues.</p>
      <a
        href={whatsapp(question)}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2.5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white transition hover:bg-emerald-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-emerald-400"
      >
        Preguntar por WhatsApp
      </a>
    </section>
  );
}
