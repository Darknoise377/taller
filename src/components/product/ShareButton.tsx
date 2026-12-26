'use client';

import { ShareIcon } from '@heroicons/react/24/outline';
import { toast } from 'sonner';

/** Opens the share menu of the phone, with WhatsApp among its options. Where there is none, it copies the link. */
export default function ShareButton({ title }: { title: string }) {
  const share = async () => {
    const url = window.location.href;
    if (navigator.share) return navigator.share({ title, url }).catch(() => { /* The visitor closed the menu. */ });
    await navigator.clipboard.writeText(url);
    toast.success('Enlace copiado');
  };
  return (
    <button type="button" onClick={share} className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg px-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
      <ShareIcon aria-hidden="true" className="size-5" />
      Compartir
    </button>
  );
}
