import type { Metadata } from 'next';
import Favorites from './Favorites';

export const metadata: Metadata = {
  title: 'Tus favoritos',
  description: 'Los repuestos que guardaste en este navegador.',
  robots: { index: false, follow: true },
};

export default function FavoritesPage() {
  return (
    <div className="bg-white text-slate-900 dark:bg-[#070617] dark:text-slate-100">
      <div className="mx-auto max-w-7xl px-4 pb-16 pt-6 sm:px-6 md:pt-8 lg:px-8">
        <h1 className="text-2xl font-extrabold tracking-tight text-[#0A2A66] dark:text-white md:text-3xl">Tus favoritos</h1>
        <Favorites />
      </div>
    </div>
  );
}
