import Image from 'next/image';
import Link from 'next/link';
import { ArrowRightIcon } from '@heroicons/react/24/outline';
import type { HomeModel } from '@/lib/seo/queries';

export default function ModelsStrip({ models }: { models: HomeModel[] }) {
  if (!models.length) return null;

  return (
    <section className="py-12">
      <div className="max-w-7xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8"
        >
          <div>
            <h3 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Repuestos por modelo de moto
            </h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Elige tu moto y mira lo que tenemos para ella
            </p>
          </div>
          <Link
            href="/products"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#2E5FA7] hover:text-[#0A2A66] dark:hover:text-white transition-colors"
          >
            Ver todos
            <ArrowRightIcon className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
          {models.map(({ name, count, image }) => (
            <Link
              key={name}
              href={`/products?q=${encodeURIComponent(name)}`}
              className="block group relative aspect-[4/3] overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-[#0A2A66] hover:shadow-xl hover:-translate-y-1 hover:border-[#2E5FA7]/40 transition-all duration-300"
            >
              {/* A part for this motorcycle. The text already says where the card goes. */}
              {image && (
                <Image
                  src={image}
                  alt=""
                  fill
                  className="object-cover group-hover:scale-110 transition-transform duration-500"
                  sizes="(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 17vw"
                />
              )}
              {/* Dark enough to read the name over a white photo. */}
              <div className="absolute inset-0 bg-gradient-to-t from-[#07122E]/95 via-[#07122E]/55 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-3">
                <p className="text-white font-extrabold text-base leading-tight">{name}</p>
                <p className="text-white/85 text-xs font-medium mt-0.5">
                  {count} {count === 1 ? 'repuesto' : 'repuestos'}
                </p>
              </div>
            </Link>
          ))}
        </div>
      </div>
    </section>
  );
}
