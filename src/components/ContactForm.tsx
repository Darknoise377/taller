'use client';

import type { FormEvent } from 'react';
import { whatsapp } from '@/lib/store/contact';

const FIELD = 'mt-1.5 block w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-base text-slate-900 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5] dark:border-slate-600 dark:bg-[#07122e] dark:text-slate-100';
const LABEL = 'block text-sm font-semibold text-slate-800 dark:text-slate-200';

/** Writes the message in WhatsApp, where the visitor reviews it before sending it. */
export default function ContactForm() {
  const send = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const [name, message] = ['name', 'message'].map((field) => String(fields.get(field)).trim());
    window.location.assign(whatsapp(`Hola, soy ${name}.\n${message}`));
  };
  return (
    <form onSubmit={send} className="mt-4 space-y-4">
      <label className={LABEL}>Tu nombre<input name="name" autoComplete="given-name" required className={FIELD} /></label>
      <label className={LABEL}>Qué necesitas<textarea name="message" rows={4} required className={FIELD} /></label>
      <button type="submit" className="min-h-[48px] w-full rounded-xl bg-emerald-700 px-6 font-bold text-white transition-colors hover:bg-emerald-800 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5] sm:w-auto">Continuar en WhatsApp</button>
    </form>
  );
}
