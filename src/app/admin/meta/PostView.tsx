'use client';

import { useState } from 'react';
import Image from 'next/image';
import { ExternalLink, Pencil, Repeat } from 'lucide-react';
import type { Reactions } from '@/lib/meta/graphApi';
import { timeWords } from '@/lib/panel/period';
import { placeOf, postReason, postState, stillOf, type SocialPost } from '@/lib/panel/social';
import { plural } from '../ui/charts';
import { FIELD, Outcome, Pill, PRIMARY, SECONDARY } from '../ui/kit';
import { useAction, usePanelData } from '../ui/usePanelData';

/** How the post did, when Facebook lets it be read. */
function HowItWent({ post }: { post: SocialPost }) {
  const { data } = usePanelData<Reactions>(`/api/meta/insights?postId=${encodeURIComponent(post.id)}`);
  if (!data) return null;
  const { likes, comments, shares, link } = data, counted = [likes !== undefined && `${likes} me gusta`, comments !== undefined && plural(comments, 'comentario', 'comentarios'), !!shares && `compartida ${plural(shares, 'vez', 'veces')}`].filter(Boolean);
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      {counted.length > 0 && <p className="font-medium">{counted.join(', ')}</p>}
      {link && <a href={link} target="_blank" rel="noopener noreferrer" className={SECONDARY}><ExternalLink aria-hidden="true" className="size-4" />Verla en {post.platform === 'INSTAGRAM' ? 'Instagram' : 'Facebook'}</a>}
    </div>
  );
}

/** One post: what it says, how it went and what can be done with it. */
export default function PostView({ post, now, onText, onAgain }: { post: SocialPost; now: number; onText: (caption: string) => Promise<unknown>; onAgain: () => void }) {
  const [caption, setCaption] = useState<string>(), saving = useAction();
  const { label, tone } = postState(post, now), reason = postReason(post, now), time = Date.parse(post.createdAt), still = stillOf(post.mediaUrl), out = post.status === 'PUBLISHED' && !!post.metaPostId;
  const save = () => void saving.run(async () => { await onText(caption!); setCaption(undefined); });
  return (
    <div className="grid gap-4 pb-6 text-sm">
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><Pill tone={tone}>{label}</Pill><span className="text-(--soft)">{placeOf(post)}, {timeWords(time, now)}</span></p>
      {reason && <p className={`rounded-xl p-3.5 font-medium ${tone === 'bad' ? 'bg-(--bad-faint) text-(--bad)' : 'bg-(--warn-faint) text-(--warn)'}`}>{reason}</p>}
      {still && <Image src={still} alt="La foto de la publicación" width={800} height={800} sizes="420px" className="max-h-80 w-full rounded-xl border border-(--line) bg-white object-contain" />}
      {caption === undefined ? <p className="whitespace-pre-wrap leading-relaxed [overflow-wrap:anywhere]">{post.caption}</p> : (
        <div>
          <label className="block"><span className="mb-1 block font-medium">El texto en Facebook</span><textarea rows={7} maxLength={5000} value={caption} onChange={({ target }) => setCaption(target.value)} autoFocus className={`${FIELD} py-2.5 leading-relaxed`} /></label>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={saving.busy || !caption.trim() || caption === post.caption} onClick={save} className={PRIMARY}>{saving.busy ? 'Cambiando el texto' : 'Cambiar el texto'}</button>
            <button type="button" disabled={saving.busy} onClick={() => setCaption(undefined)} className={SECONDARY}>Dejarlo como estaba</button>
          </div>
          <Outcome problem={saving.problem} />
        </div>
      )}
      {out && <HowItWent post={post} />}
      {caption === undefined && (
        <div className="flex flex-wrap gap-2 border-t border-(--line) pt-4">
          {out && post.platform !== 'INSTAGRAM' && <button type="button" onClick={() => setCaption(post.caption)} className={SECONDARY}><Pencil aria-hidden="true" className="size-4" />Corregir el texto</button>}
          <button type="button" onClick={onAgain} className={post.status === 'FAILED' ? PRIMARY : SECONDARY}><Repeat aria-hidden="true" className="size-4" />Publicarla otra vez</button>
        </div>
      )}
    </div>
  );
}
