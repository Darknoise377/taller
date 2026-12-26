'use client';

import { useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { CheckBadgeIcon, StarIcon } from '@heroicons/react/24/solid';
import { useCustomerAuth } from '@/context/CustomerAuthContext';

export interface ProductReview {
  id: number;
  rating: number;
  comment: string | null;
  author: string;
  createdAt: Date;
  verifiedPurchase: boolean;
}

const STARS = [1, 2, 3, 4, 5];
const day = (date: Date) => new Date(date).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Bogota' });
const star = (on: boolean) => on ? 'text-amber-500' : 'text-slate-300 dark:text-slate-600';

/** What the buyers of a part say. Only who bought it can write, and without reviews it takes one line. */
export default function ProductReviews({ productId, address, reviews }: { productId: string; address: string; reviews: ProductReview[] }) {
  const { user } = useCustomerAuth();
  const [bought, setBought] = useState(false);
  const [writing, setWriting] = useState(false);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [sending, setSending] = useState(false);
  const [thanks, setThanks] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!user) return;
    let current = true;
    fetch(`/api/cuenta/verificar-compra?productId=${encodeURIComponent(productId)}`)
      .then((response) => response.json())
      .then((data) => { if (current) setBought(Boolean(data?.purchased)); })
      .catch(() => { /* Without the answer nobody is invited to write: the server would check it again anyway. */ });
    return () => { current = false; };
  }, [user, productId]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    setError('');
    setSending(true);
    try {
      const response = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId, rating, comment }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) return setError(data?.error || 'No pudimos guardar tu reseña. Inténtalo otra vez.');
      setThanks(data?.message || 'Gracias por tu reseña.');
      setWriting(false);
    } catch {
      setError('No hay conexión. Inténtalo otra vez.');
    } finally {
      setSending(false);
    }
  };

  const invitation = thanks || writing || (user && !bought) ? null : (
    <p className="text-sm text-slate-600 dark:text-slate-400">
      ¿Ya lo compraste?{' '}
      {user
        ? <button type="button" onClick={() => setWriting(true)} className="py-2 font-semibold text-[#2E5FA7] underline dark:text-[#8FB6EA]">Escribe tu reseña</button>
        : <Link href={`/cuenta/login?redirect=${encodeURIComponent(address)}`} className="inline-block py-2 font-semibold text-[#2E5FA7] underline dark:text-[#8FB6EA]">Entra a tu cuenta y cuéntanos cómo te fue</Link>}
    </p>
  );

  return (
    <section id="resenas" aria-label="Reseñas" className="mt-14 scroll-mt-28">
      {reviews.length > 0 && (
        <>
          <h2 className="text-xl font-bold text-[#0A2A66] dark:text-white">Reseñas</h2>
          <ul className="mt-2 divide-y divide-slate-200 dark:divide-slate-800">
            {reviews.map((review) => (
              <li key={review.id} className="py-4">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span role="img" aria-label={`${review.rating} de 5`} className="flex">
                    {STARS.map((value) => <StarIcon key={value} aria-hidden="true" className={`size-4 ${star(value <= review.rating)}`} />)}
                  </span>
                  <strong>{review.author}</strong>
                  {review.verifiedPurchase && (
                    <span className="flex items-center gap-1 text-emerald-700 dark:text-emerald-400">
                      <CheckBadgeIcon aria-hidden="true" className="size-4" /> Compra verificada
                    </span>
                  )}
                  <span className="text-slate-600 dark:text-slate-400">{day(review.createdAt)}</span>
                </p>
                {review.comment && <p className="mt-1.5 max-w-[70ch] leading-relaxed text-slate-700 dark:text-slate-300">{review.comment}</p>}
              </li>
            ))}
          </ul>
        </>
      )}

      {invitation}
      {thanks && <p role="status" className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">{thanks}</p>}

      {writing && (
        <form onSubmit={send} className="mt-3 max-w-xl space-y-4 rounded-2xl border border-slate-200 p-4 dark:border-slate-700">
          <fieldset>
            <legend className="text-sm font-semibold">¿Cuántas estrellas le das?</legend>
            <div className="mt-1 flex">
              {STARS.map((value) => (
                <button key={value} type="button" aria-label={value === 1 ? '1 estrella' : `${value} estrellas`} aria-pressed={value === rating} onClick={() => setRating(value)} className="grid size-11 place-items-center">
                  <StarIcon aria-hidden="true" className={`size-7 ${star(value <= rating)}`} />
                </button>
              ))}
            </div>
          </fieldset>
          <label className="block text-sm font-semibold">
            Tu comentario, si quieres
            <textarea value={comment} onChange={(event) => setComment(event.target.value)} maxLength={500} rows={3} className="mt-1.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-base font-normal dark:border-slate-600 dark:bg-slate-900" />
          </label>
          {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
          <div className="flex gap-3">
            <button type="submit" disabled={sending} className="min-h-11 rounded-xl bg-[#0A2A66] px-5 font-bold text-white transition hover:bg-[#123a85] disabled:opacity-60 dark:bg-[#2E5FA7]">{sending ? 'Publicando…' : 'Publicar reseña'}</button>
            <button type="button" onClick={() => setWriting(false)} className="min-h-11 px-3 font-semibold text-slate-600 dark:text-slate-300">Cancelar</button>
          </div>
        </form>
      )}
    </section>
  );
}
