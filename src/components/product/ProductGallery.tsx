'use client';

import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from 'react';
import Image from 'next/image';
import { ChevronLeftIcon, ChevronRightIcon, MagnifyingGlassPlusIcon, XMarkIcon } from '@heroicons/react/24/outline';
import { BLUR_DATA_URL } from '@/lib/placeholder';
import { cn } from '@/lib/utils';

type GalleryProps = { images: string[]; name: string };

const ROUND = 'absolute z-10 grid size-11 place-items-center rounded-full transition';

function Lightbox({ images, name, start, onClose }: GalleryProps & { start: number; onClose: () => void }) {
  const [index, setIndex] = useState(start);
  const close = useRef<HTMLButtonElement>(null);
  const move = useCallback((step: number) => setIndex((current) => (current + step + images.length) % images.length), [images.length]);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key === 'ArrowLeft') move(-1);
      if (event.key === 'ArrowRight') move(1);
    };
    close.current?.focus();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [onClose, move]);

  return (
    <div role="dialog" aria-modal="true" aria-label={`Fotos de ${name}`} className="fixed inset-0 z-[200] bg-black/95" onClick={onClose}>
      <Image src={images[index]} alt={`${name}, foto ${index + 1} de ${images.length}`} fill sizes="100vw" className="object-contain p-4 sm:p-10" onClick={(event) => event.stopPropagation()} />
      <button ref={close} type="button" onClick={onClose} aria-label="Cerrar las fotos" className={`${ROUND} right-4 top-4 bg-white/15 text-white hover:bg-white/30`}>
        <XMarkIcon className="size-7" />
      </button>
      {images.length > 1 && ([[-1, 'Foto anterior', 'left-3 sm:left-6', ChevronLeftIcon], [1, 'Foto siguiente', 'right-3 sm:right-6', ChevronRightIcon]] as const).map(([step, label, side, Icon]) => (
        <button key={label} type="button" aria-label={label} onClick={(event) => { event.stopPropagation(); move(step); }} className={`${ROUND} ${side} top-1/2 -translate-y-1/2 bg-white/15 text-white hover:bg-white/30`}>
          <Icon className="size-7" />
        </button>
      ))}
    </div>
  );
}

/** The photos of a part: beside each other on a computer, one that slides with the finger on a phone. */
export default function ProductGallery({ images, name }: GalleryProps) {
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const touchStart = useRef<number | null>(null);
  const several = images.length > 1;
  const move = (step: number) => setIndex((current) => (current + step + images.length) % images.length);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'ArrowLeft') move(-1);
    if (event.key === 'ArrowRight') move(1);
  };
  const onTouchEnd = (event: TouchEvent) => {
    const moved = touchStart.current === null ? 0 : touchStart.current - event.changedTouches[0].clientX;
    touchStart.current = null;
    if (several && Math.abs(moved) > 50) move(moved > 0 ? 1 : -1);
  };

  return (
    <div className="flex gap-3">
      {open && <Lightbox images={images} name={name} start={index} onClose={() => setOpen(false)} />}

      {several && (
        <div className="hidden shrink-0 flex-col gap-2 md:flex">
          {images.map((image, photo) => (
            <button
              key={image}
              type="button"
              onClick={() => setIndex(photo)}
              aria-label={`Ver la foto ${photo + 1}`}
              aria-current={index === photo}
              className={cn(
                'relative size-[72px] overflow-hidden rounded-xl border-2 bg-white transition',
                index === photo ? 'border-[#0A2A66] dark:border-[#5B8DD9]' : 'border-slate-200 opacity-70 hover:border-slate-400 hover:opacity-100 dark:border-slate-700',
              )}
            >
              <Image src={image} alt="" fill sizes="72px" loading="lazy" className="object-contain p-1" />
            </button>
          ))}
        </div>
      )}

      <figure
        onMouseMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          setZoom({ x: ((event.clientX - box.left) / box.width) * 100, y: ((event.clientY - box.top) / box.height) * 100 });
        }}
        onMouseLeave={() => setZoom(null)}
        onTouchStart={(event) => { touchStart.current = event.touches[0].clientX; }}
        onTouchEnd={onTouchEnd}
        className="group relative aspect-square min-w-0 flex-1 overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-slate-700"
      >
        <Image
          key={index}
          src={images[index]}
          alt={several ? `${name}, foto ${index + 1}` : name}
          fill
          priority={index === 0}
          placeholder="blur"
          blurDataURL={BLUR_DATA_URL}
          sizes="(max-width: 1023px) 100vw, 50vw"
          className={cn('object-contain p-2 transition-transform duration-200', zoom && 'md:scale-[1.7]')}
          style={zoom ? { transformOrigin: `${zoom.x}% ${zoom.y}%` } : undefined}
        />
        <button
          type="button"
          aria-label={`Ampliar las fotos de ${name}`}
          onClick={() => setOpen(true)}
          onKeyDown={onKeyDown}
          className="absolute inset-0 cursor-zoom-in rounded-2xl focus:outline-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-[#5B9BD5]"
        >
          <MagnifyingGlassPlusIcon aria-hidden="true" className="absolute right-3 top-3 size-9 rounded-full bg-white/90 p-2 text-slate-700 shadow-sm transition-opacity md:opacity-0 md:group-hover:opacity-100" />
        </button>
        {several && (
          <figcaption className="pointer-events-none absolute bottom-3 right-3 rounded-full bg-slate-900/75 px-2.5 py-1 text-xs font-semibold tabular-nums text-white">
            <span className="sr-only">Foto </span>{index + 1} de {images.length}
          </figcaption>
        )}
        {several && ([[-1, 'Foto anterior', 'left-3', ChevronLeftIcon], [1, 'Foto siguiente', 'right-3', ChevronRightIcon]] as const).map(([step, label, side, Icon]) => (
          <button key={label} type="button" aria-label={label} onClick={() => move(step)} className={`${ROUND} ${side} top-1/2 -translate-y-1/2 bg-white/90 text-slate-800 shadow-md hover:bg-white`}>
            <Icon className="size-5" />
          </button>
        ))}
      </figure>
    </div>
  );
}
