'use client';

import { useRef, useState } from 'react';
import Image from 'next/image';
import { ImagePlus, LoaderCircle, Star, Trash2 } from 'lucide-react';
import { smaller } from '@/lib/panel/photo';
import { uploadImage } from '@/services/productService';
import { FIELD, FOCUS, Outcome, Problem, SECONDARY } from '../ui/kit';
import { askPanel, useAction } from '../ui/usePanelData';

const TOOL = `grid h-9 flex-1 place-items-center text-(--soft) hover:bg-(--faint) hover:text-(--ink) ${FOCUS} focus-visible:ring-inset`;

/** The photos of a part. The first one is the cover in the store. `onAdd` receives the ones that finish arriving. */
export default function PartPhotos({ images, most = 5, invent = true, problem, onChange, onAdd }: { images: string[]; most?: number; /** Whether the assistant may make another one. */ invent?: boolean; problem?: string; onChange: (images: string[]) => void; onAdd: (images: string[]) => void }) {
  const picker = useRef<HTMLInputElement>(null), [arriving, setArriving] = useState(0), sending = useAction();
  const room = most - images.length - arriving;

  const upload = (list: FileList | null) => {
    const files = [...list ?? []].slice(0, room);
    if (picker.current) picker.current.value = '';
    if (!files.length) return;
    setArriving(files.length);
    void sending.run(async () => {
      const results = await Promise.allSettled(files.map(async (file) => (await uploadImage(await smaller(file))).url));
      setArriving(0);
      onAdd(results.flatMap((result) => result.status === 'fulfilled' ? [result.value] : []));
      const failed = results.filter((result) => result.status === 'rejected');
      if (failed.length) throw new Error(`${failed.length === 1 ? 'Una foto no subió' : `${failed.length} fotos no subieron`}. ${(failed[0].reason as Error).message}`);
    });
  };

  return (
    <section aria-label="Fotos" className="text-sm">
      <div className="mb-2 flex items-baseline justify-between gap-4"><h3 className="font-medium">Fotos</h3><p className="text-(--soft)">{images.length} de {most}</p></div>
      <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
        {images.map((url, index) => (
          <li key={url} className="overflow-hidden rounded-xl border border-(--line) bg-(--card)">
            <div className="relative aspect-square bg-white">
              <Image src={url} alt={`Foto ${index + 1}`} fill sizes="160px" className="object-contain" />
              {index === 0 && <span className="absolute left-1.5 top-1.5 rounded-md bg-[#0a2a66] px-1.5 py-0.5 text-xs font-semibold text-white">Portada</span>}
            </div>
            <div className="flex divide-x divide-(--line) border-t border-(--line)">
              {index > 0 && <button type="button" onClick={() => onChange([url, ...images.filter((other) => other !== url)])} aria-label={`Poner la foto ${index + 1} de portada`} title="Poner de portada" className={TOOL}><Star aria-hidden="true" className="size-4" /></button>}
              <button type="button" onClick={() => onChange(images.filter((other) => other !== url))} aria-label={`Quitar la foto ${index + 1}`} title="Quitar" className={TOOL}><Trash2 aria-hidden="true" className="size-4" /></button>
            </div>
          </li>
        ))}
        {arriving > 0 && <li role="status" className="grid aspect-square place-items-center content-center gap-1 rounded-xl border border-dashed border-(--line) text-(--soft)"><LoaderCircle aria-hidden="true" className="size-5 motion-safe:animate-spin" />Subiendo {arriving}</li>}
        {room > 0 && !arriving && (
          <li>
            <button type="button" data-missing={Boolean(problem) || undefined} onClick={() => picker.current?.click()}
              className={`grid aspect-square w-full place-items-center content-center gap-1 rounded-xl border border-dashed ${problem ? 'border-(--bad)' : 'border-(--soft)'} font-medium text-(--link) hover:bg-(--faint) ${FOCUS}`}>
              <ImagePlus aria-hidden="true" className="size-6" />Agregar
            </button>
          </li>
        )}
      </ul>
      <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={({ target }) => upload(target.files)} />
      <Problem>{problem}</Problem>
      <Outcome problem={sending.problem} />
      {invent && images.length < most && <Invented cover={images[0]} onAdd={(url) => onAdd([url])} />}
    </section>
  );
}

/** Another view of the part made by the assistant from its cover. */
function Invented({ cover, onAdd }: { cover?: string; onAdd: (url: string) => void }) {
  const [wish, setWish] = useState(''), [url, setUrl] = useState<string>(), making = useAction();
  const make = () => void making.run(async () => { setUrl((await askPanel<{ url: string }>('/api/admin/products/generate-image', { method: 'POST', body: JSON.stringify({ prompt: wish.trim(), mainImageUrl: cover }) })).url); });
  return (
    <details className="mt-3">
      <summary className={`w-fit cursor-pointer rounded font-semibold text-(--link) ${FOCUS}`}>Crear otra foto con IA</summary>
      <div className="mt-2 rounded-xl bg-(--faint) p-3.5">
        <label className="block"><span className="mb-1 block font-medium">Cómo la quieres</span>
          <input value={wish} onChange={({ target }) => setWish(target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); if (wish.trim()) make(); } }} placeholder="Sobre fondo blanco" className={FIELD} /></label>
        <p className="mt-1 text-(--soft)">Úsala solo si se parece de verdad al repuesto que vas a entregar.</p>
        <button type="button" disabled={making.busy || !wish.trim()} onClick={make} className={`${SECONDARY} mt-3`}>{making.busy ? 'Creando la foto' : 'Crear la foto'}</button>
        {url && (
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <Image src={url} alt="La foto creada" width={112} height={112} className="size-28 rounded-lg border border-(--line) bg-white object-contain" />
            <button type="button" onClick={() => { onAdd(url); setUrl(undefined); setWish(''); }} className={SECONDARY}>Agregarla a las fotos</button>
          </div>
        )}
        <Outcome problem={making.problem} />
      </div>
    </details>
  );
}
