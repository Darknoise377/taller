import type { Metadata } from 'next';
import PartsMenu from '@/components/PartsMenu';
import { TEXT_LINK } from '@/components/InfoPage';
import { whatsapp } from '@/lib/store/contact';

export const metadata: Metadata = {
  title: 'Página no encontrada',
  description: 'Esta página ya no existe. Busca tu repuesto por moto o por tipo.',
  robots: { index: false, follow: true },
};

/** Google and old messages keep the address of parts that are no longer there: whoever arrives still needs a part. */
export default function NotFound() {
  return (
    <div className="bg-white text-slate-900 dark:bg-[#070617] dark:text-slate-100">
      <div className="mx-auto max-w-7xl px-4 pb-16 pt-8 sm:px-6 md:pt-12 lg:px-8">
        <h1 className="text-3xl font-extrabold tracking-tight text-[#0A2A66] dark:text-white">Esta página ya no existe</h1>
        <p className="mb-9 mt-3 max-w-2xl text-lg text-slate-700 dark:text-slate-300">
          Busca el repuesto por su nombre aquí arriba, elige tu moto, o{' '}
          <a href={whatsapp('Hola, no encontré este repuesto en la página: ')} target="_blank" rel="noopener noreferrer" className={TEXT_LINK}>pregúntanos por WhatsApp</a>.
        </p>
        <PartsMenu />
      </div>
    </div>
  );
}
