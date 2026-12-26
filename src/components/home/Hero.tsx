import IntentLink from '@/components/IntentLink';
import type { HomeModel } from '@/lib/seo/queries';
import HeroPhoto from './HeroPhoto';

/** What they ask at the counter, and its answers: the motorcycles that have parts, as their number plates. */
export default function Hero({ models }: { models: HomeModel[] }) {
  return (
    <section className="home-hero relative isolate overflow-hidden text-white">
      <HeroPhoto />
      <div className="relative mx-auto max-w-7xl px-4 pb-6 sm:px-6 lg:px-8 lg:py-14">
        <div className="lg:max-w-[30rem]">
          <p className="holiday-on holiday-title">Navidad <em>sobre ruedas</em></p>
          <h1 className="home-question text-balance">¿Para qué moto es el repuesto?</h1>
          <p className="mt-2 text-white/85 lg:text-lg">Originales y genéricos, con envío a toda Colombia.</p>
          {models.length > 0 && (
            <ul className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-2 lg:gap-3">
              {models.map(({ slug, name, count }) => (
                <li key={slug}>
                  <IntentLink href={`/repuestos/${slug}`} className="plate">
                    <span className="block text-lg font-extrabold leading-tight tracking-tight sm:text-xl">{name}</span>{' '}
                    <span className="block text-xs font-semibold">{count} {count === 1 ? 'repuesto' : 'repuestos'}</span>
                  </IntentLink>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-3">
            <IntentLink href="/products" className="relative inline-flex min-h-[44px] items-center rounded font-semibold underline underline-offset-4 focus:outline-none focus-visible:ring-4 focus-visible:ring-[#5B9BD5]">
              ¿Es otra moto? Mira todos los repuestos
            </IntentLink>
          </p>
        </div>
      </div>
    </section>
  );
}
