import Image from 'next/image';
import Link from 'next/link';
import { TrashIcon } from '@heroicons/react/24/outline';
import Quantity from '@/components/Quantity';
import { formatCurrency } from '@/utils/formatCurrency';

type CartLineProps = {
  href: string;
  name: string;
  photo?: string | null;
  detail?: string;
  price: number;
  quantity: number;
  /** Carts saved long ago do not say it. */
  stock?: number;
  onChange: (quantity: number) => void;
  onOpen: () => void;
};

/** A part or a combo in the cart. */
export default function CartLine({ href, name, photo, detail, price, quantity, stock, onChange, onOpen }: CartLineProps) {
  const last = stock !== undefined && quantity >= stock;
  return (
    <li className="flex gap-3 py-4">
      <div className="relative size-20 shrink-0 overflow-hidden rounded-xl border border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-800">
        {photo && <Image src={photo} alt="" fill sizes="80px" unoptimized={photo.startsWith('data:')} className="object-cover" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-1">
          <Link href={href} onClick={onOpen} className="line-clamp-3 flex-1 rounded text-sm font-semibold leading-snug hover:underline focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]">{name}</Link>
          <button type="button" onClick={() => onChange(0)} aria-label={`Sacar del carrito ${name}`} className="-mr-2 -mt-2 grid size-11 shrink-0 place-items-center rounded-full text-slate-500 transition-colors hover:text-red-700 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5] dark:text-slate-400 dark:hover:text-red-400">
            <TrashIcon aria-hidden="true" className="size-5" />
          </button>
        </div>
        {detail && <p className="text-xs font-semibold text-[#8B1E2F] dark:text-[#f1d69c]">{detail}</p>}
        {last && <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">{stock === 1 ? 'Queda 1 unidad' : `Quedan ${stock} unidades`}</p>}
        <div className="mt-2 flex items-end justify-between gap-3">
          <Quantity value={quantity} stock={stock} of={name} onChange={onChange} />
          <p className="ml-auto text-right tabular-nums">
            {quantity > 1 && <span className="block text-xs text-slate-600 dark:text-slate-400">{formatCurrency(price)} cada uno</span>}
            <span className="text-base font-bold text-[#0A2A66] dark:text-white">{formatCurrency(price * quantity)}</span>
          </p>
        </div>
      </div>
    </li>
  );
}
