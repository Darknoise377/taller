'use client';

import { useRef } from 'react';
import { uploadImage } from '@/services/productService';
import { Outcome, SECONDARY } from './kit';
import { useAction } from './usePanelData';

/** A video of a few seconds, which is what the store receives. */
export default function VideoField({ url, onChange }: { url: string; onChange: (url: string) => void }) {
  const film = useRef<HTMLInputElement>(null), sending = useAction();
  const upload = (file?: File) => {
    if (film.current) film.current.value = '';
    if (file) void sending.run(async () => {
      if (file.size > 4_000_000) throw new Error('El video pesa más de 4 MB, que es lo que recibe la tienda. Recórtalo a unos segundos.');
      onChange((await uploadImage(file)).url);
    });
  };
  return (
    <div>
      <h3 className="mb-1.5 font-medium">Video</h3>
      {url && <video src={url.replace('/image/upload/', '/video/upload/')} controls playsInline preload="metadata" className="mb-2 max-h-64 rounded-xl bg-black" />}
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={sending.busy} onClick={() => film.current?.click()} className={SECONDARY}>{sending.busy ? 'Subiendo el video' : url ? 'Cambiar el video' : 'Agregar un video'}</button>
        {url && <button type="button" onClick={() => onChange('')} className={SECONDARY}>Quitar el video</button>}
      </div>
      <p className="mt-1 text-(--soft)">Hasta 4 MB: unos segundos.</p>
      <input ref={film} type="file" accept="video/mp4,video/webm,video/quicktime" hidden onChange={({ target }) => upload(target.files?.[0])} />
      <Outcome problem={sending.problem} />
    </div>
  );
}
