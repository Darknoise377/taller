'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { XMarkIcon } from '@heroicons/react/24/outline';

const SIDES = {
  bottom: 'sheet-in inset-x-0 bottom-0 top-auto max-h-[85dvh] max-w-none rounded-t-3xl',
  right: 'panel-in inset-y-0 left-auto right-0 h-dvh max-h-none max-w-md',
  /** The same with room for a form. */
  wide: 'panel-in inset-y-0 left-auto right-0 h-dvh max-h-none max-w-2xl',
};

/** A panel over the page, from the bottom of a phone or from the right. The browser keeps the focus inside, closes it with Escape and puts it over everything. */
export default function Sheet({ title, side = 'bottom', onClose, children }: { title: string; side?: keyof typeof SIDES; onClose: () => void; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  // Closed by the browser and not just taken away, so the focus returns to the button that opened it.
  const close = () => dialog.current?.close();
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) close(); }}
      className={`${SIDES[side]} m-0 w-full overflow-y-auto overscroll-contain bg-white text-slate-900 backdrop:bg-black/50 dark:bg-[#0b1220] dark:text-slate-100`}
    >
      <div className={`bg-inherit px-4 ${side !== 'bottom' ? 'flex min-h-full flex-col' : 'pb-[max(1.25rem,env(safe-area-inset-bottom))]'}`}>
        <div className="sticky top-0 z-10 -mx-4 flex items-center justify-between bg-inherit px-4 py-2">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" onClick={close} aria-label="Cerrar" className="-mr-2 grid size-11 place-items-center rounded-full text-slate-600 dark:text-slate-300">
            <XMarkIcon aria-hidden="true" className="size-6" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
