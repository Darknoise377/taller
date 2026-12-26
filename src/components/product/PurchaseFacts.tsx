import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowUturnLeftIcon, LockClosedIcon, MapPinIcon } from '@heroicons/react/24/outline';
import { CONTACT } from '@/lib/store/contact';

const LINK = 'font-semibold text-[#2E5FA7] underline dark:text-[#8FB6EA]';

function Fact({ icon: Icon, children }: { icon: typeof MapPinIcon; children: ReactNode }) {
  return (
    <li className="flex gap-3">
      <Icon aria-hidden="true" className="size-5 shrink-0 text-[#2E5FA7] dark:text-[#8FB6EA]" />
      <span>{children}</span>
    </li>
  );
}

/** What a buyer wants to know before paying a store that they do not know yet. */
export default function PurchaseFacts() {
  return (
    <ul className="space-y-3 border-y border-slate-200 py-4 text-sm dark:border-slate-800">
      <Fact icon={LockClosedIcon}>Pagas en línea con tarjeta, PSE o Nequi, por Wompi.</Fact>
      <Fact icon={ArrowUturnLeftIcon}>
        Tienes 5 días hábiles para devolverlo, y garantía legal. <Link href="/devoluciones" className={LINK}>Cómo funciona</Link>
      </Fact>
      <Fact icon={MapPinIcon}>
        También nos encuentras en el taller: {CONTACT.street}, {CONTACT.town}. <a href={CONTACT.map} target="_blank" rel="noopener noreferrer" className={LINK}>Ver en el mapa</a>
      </Fact>
    </ul>
  );
}
