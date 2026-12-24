'use client';

import Link, { useLinkStatus } from 'next/link';
import { useState, type ComponentProps } from 'react';

/** Covers the card while its page arrives, so the visitor sees that the tap counted. */
function Opening() {
  const { pending } = useLinkStatus();
  if (!pending) return null;
  return (
    <span role="status" className="opening absolute inset-0 z-20 grid place-items-center bg-white/60 dark:bg-slate-900/60">
      <span className="sr-only">Abriendo…</span>
      <span aria-hidden="true" className="size-8 animate-spin rounded-full border-[3px] border-[#0A2A66]/20 border-t-[#0A2A66] dark:border-white/20 dark:border-t-white" />
    </span>
  );
}

/** For lists: downloads the next page when the visitor points at the link or touches it, not once per visible card. */
export default function IntentLink({ children, ...props }: Omit<ComponentProps<typeof Link>, 'prefetch'>) {
  const [wanted, setWanted] = useState(false);
  const want = () => setWanted(true);
  return (
    <Link {...props} prefetch={wanted ? null : false} onPointerEnter={want} onFocus={want}>
      {children}
      <Opening />
    </Link>
  );
}
