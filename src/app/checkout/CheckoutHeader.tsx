import Image from 'next/image';
import Link from 'next/link';
import { TEXT_LINK } from '@/components/InfoPage';

/** The only thing over the pages of a purchase: whose store this is and the way back to it. */
export default function CheckoutHeader() {
  return (
    <header className="flex items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 py-2 dark:border-slate-800 dark:bg-[#07122e] sm:px-6 lg:px-[max(2rem,calc(50%-34rem))]">
      <Link href="/" className="flex min-h-[44px] items-center gap-2.5 rounded-lg focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]">
        <Image src="/logo.png" alt="" width={36} height={36} className="size-9 rounded-full object-cover" />
        <span className="font-extrabold tracking-tight text-[#0A2A66] dark:text-white">Motoservicio A&amp;R</span>
      </Link>
      <Link href="/products" className={`inline-flex min-h-[44px] items-center text-sm ${TEXT_LINK}`}>Volver a la tienda</Link>
    </header>
  );
}
