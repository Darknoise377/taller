import type { ReactNode } from 'react';

/** For the pages that explain something: one title and text of a comfortable width, with the headings and lists already dressed. */
const TEXT = [
  'mt-8 leading-relaxed text-slate-700 dark:text-slate-300',
  '[&_h2]:mt-9 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:leading-snug [&_h2]:text-slate-900 dark:[&_h2]:text-white',
  '[&_p]:mt-3 [&_strong]:font-bold [&_strong]:text-slate-900 dark:[&_strong]:text-white',
  '[&_ol]:mt-3 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-5 [&_ul]:mt-3 [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5',
].join(' ');

export const TEXT_LINK = 'rounded font-semibold text-[#2E5FA7] underline underline-offset-2 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5] dark:text-[#8FB6EA]';
export const WHATSAPP_BUTTON = 'inline-flex min-h-[48px] items-center justify-center rounded-xl bg-emerald-700 px-6 font-bold text-white transition-colors hover:bg-emerald-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]';

/** @param plain when what goes inside brings its own look */
export default function InfoPage({ title, intro, updated, plain, children }: { title: string; intro: ReactNode; updated?: string; plain?: boolean; children: ReactNode }) {
  return (
    <div className="bg-white text-slate-900 dark:bg-[#070617] dark:text-slate-100">
      <article className="mx-auto max-w-3xl px-4 pb-16 pt-8 sm:px-6 md:pt-12">
        <h1 className="text-balance text-3xl font-extrabold tracking-tight text-[#0A2A66] dark:text-white md:text-4xl">{title}</h1>
        <p className="mt-3 text-lg leading-relaxed text-slate-700 dark:text-slate-300">{intro}</p>
        <div className={plain ? 'mt-8' : TEXT}>{children}</div>
        {updated && <p className="mt-10 border-t border-slate-200 pt-5 text-sm text-slate-600 dark:border-slate-700 dark:text-slate-400">Última actualización: {updated}</p>}
      </article>
    </div>
  );
}
