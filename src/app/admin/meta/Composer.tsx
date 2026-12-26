'use client';

import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import type { Platform } from '@/lib/meta/graphApi';
import type { CatalogueItem } from '@/lib/panel/catalogue';
import { comboState, type PanelCombo } from '@/lib/panel/combos';
import { offerState, offerWords, type PanelOffer } from '@/lib/panel/offers';
import { comboSubject, firstCaption, MOST_PHOTOS, offerSubject, partSubject, PLACES, withLink, type Connection, type SocialPost, type Subject } from '@/lib/panel/social';
import { readableName } from '@/lib/catalog/partName';
import PartPhotos from '../products/PartPhotos';
import { plural } from '../ui/charts';
import { Choice, Empty, Failure, Field, FIELD, LINK, Outcome, Rows, SECONDARY, Skeleton } from '../ui/kit';
import PartPicker from '../ui/PartPicker';
import SheetForm from '../ui/SheetForm';
import { useDraft } from '../ui/useDraft';
import { askPanel, useAction, usePanelData } from '../ui/usePanelData';
import VideoField from '../ui/VideoField';

export interface PostDraft { /** Something that is not in the store. */ own: boolean; subject: Subject | null; photos: string[]; video: string; withVideo: boolean; caption: string; platform: Platform }
const NEW: PostDraft = { own: false, subject: null, photos: [], video: '', withVideo: false, caption: '', platform: 'FACEBOOK' };
const LONGEST = 2200;
const KINDS = [{ value: 'repuesto', label: 'Un repuesto' }, { value: 'combo', label: 'Un combo' }, { value: 'oferta', label: 'Una oferta' }, { value: 'otro', label: 'Otra cosa' }] as const;

/** A post that is made again starts with what it had. */
export const againFrom = ({ caption, mediaUrl, platform }: SocialPost): PostDraft => {
  const withVideo = /\/video\/upload\//.test(mediaUrl);
  return { ...NEW, own: true, caption, platform, withVideo, video: withVideo ? mediaUrl : '', photos: withVideo ? [] : [mediaUrl] };
};
export const about = (subject: Subject, site: string): PostDraft => ({ ...NEW, subject, photos: subject.photos, video: subject.video ?? '', caption: firstCaption(subject, site) });

const Loading = () => <div role="status" aria-label="Cargando" className="grid gap-3"><Skeleton className="h-11" /><Skeleton className="h-64" /></div>;

function ChoosePart({ onPick }: { onPick: (subject: Subject) => void }) {
  const { data, error, reload } = usePanelData<CatalogueItem[]>('/api/admin/products'), opening = useAction();
  const pick = ({ id }: CatalogueItem) => void opening.run(async () => { onPick(partSubject(await askPanel<Parameters<typeof partSubject>[0]>(`/api/admin/products/${encodeURIComponent(id)}`))); });
  if (error) return <Failure message={error} onRetry={reload} />;
  return data ? <div aria-busy={opening.busy} className={opening.busy ? 'pointer-events-none opacity-60' : ''}><Outcome problem={opening.problem} /><PartPicker label="Qué repuesto" items={data} onPick={pick} /></div> : <Loading />;
}

function ChooseCombo({ now, onPick }: { now: number; onPick: (subject: Subject) => void }) {
  const { data, error, reload } = usePanelData<PanelCombo[]>('/api/admin/combos');
  if (error) return <Failure message={error} onRetry={reload} />;
  if (!data) return <Loading />;
  const shown = data.filter((combo) => comboState(combo, now).shown);
  return shown.length ? <Rows rows={shown.map((combo) => ({ key: combo.id, title: readableName(combo.name), note: comboState(combo, now).label, onOpen: () => onPick(comboSubject(combo)) }))} /> : <Empty title="No hay combos en la tienda" />;
}

function ChooseOffer({ now, onPick }: { now: number; onPick: (subject: Subject) => void }) {
  const offers = usePanelData<PanelOffer[]>('/api/admin/flash-sales'), parts = usePanelData<CatalogueItem[]>('/api/admin/products'), failed = offers.error ? offers : parts.error ? parts : undefined;
  if (failed) return <Failure message={failed.error!} onRetry={failed.reload} />;
  if (!offers.data || !parts.data) return <Loading />;
  const running = offers.data.filter((offer) => offerState(offer, now).id === 'en-curso');
  return running.length ? <Rows rows={running.map((offer) => ({ key: offer.id, title: offer.name, note: `${offerWords(offer)}. ${offerState(offer, now).label}`, onOpen: () => onPick(offerSubject(offer, parts.data!)) }))} /> : <Empty title="No hay ofertas en curso">Cuando tengas una, la puedes anunciar desde aquí.</Empty>;
}

/** Makes a post: what it shows, its photos, its text and where it goes out. */
export default function Composer({ id, start = NEW, connection, site, now, onPublished }: { id: string; start?: PostDraft; connection: Connection; site: string; now: number; onPublished: (platform: Platform, problem?: string) => void }) {
  const { value: draft, change, written } = useDraft(`publicación ${id}`, start), { subject, photos, video, withVideo, caption, platform } = draft;
  const [choosing, setChoosing] = useState(!subject && !draft.own), [kind, setKind] = useState<(typeof KINDS)[number]['value']>('repuesto'), [before, setBefore] = useState<string>(), writing = useAction();
  const where = connection.instagram ? platform : 'FACEBOOK', media = withVideo ? video ? [video] : [] : photos;
  const missing = !media.length ? withVideo ? 'Agrega el video.' : 'Agrega al menos una foto.' : !caption.trim() ? 'Escribe el texto de la publicación.'
    : where !== 'FACEBOOK' && caption.length > LONGEST ? `En Instagram caben ${LONGEST.toLocaleString('es-CO')} letras: acorta el texto o publica solo en Facebook.` : undefined;

  const pick = (chosen: Subject) => {
    if (caption.trim()) setBefore(caption);
    change({ ...about(chosen, site), platform });
    setChoosing(false);
  };
  const write = () => void writing.run(async () => {
    const { name, text, fact } = subject!;
    const answer = await askPanel<{ caption: string }>('/api/meta/generate-caption', { method: 'POST', body: JSON.stringify({ name, text, fact }) });
    setBefore(caption);
    change({ caption: withLink(answer.caption, subject!, site) });
    return 'Listo. Léelo antes de publicar: lo que diga es lo que le prometes a quien compra.';
  });
  const publish = async () => {
    if (missing) throw new Error(missing);
    const { problem } = await askPanel<{ problem?: string }>('/api/meta/publish', { method: 'POST', body: JSON.stringify({ mediaUrls: media, caption, platform: where, isVideo: withVideo }) });
    onPublished(where, problem);
  };

  if (choosing) return (
    <div className="grid gap-4 pb-6 text-sm">
      <Choice label="Qué vas a publicar" options={KINDS} value={kind} onChange={(value) => { setKind(value); if (value === 'otro') { change({ own: true, subject: null }); setChoosing(false); } }} />
      {kind === 'repuesto' ? <ChoosePart onPick={pick} /> : kind === 'combo' ? <ChooseCombo now={now} onPick={pick} /> : <ChooseOffer now={now} onPick={pick} />}
    </div>
  );
  return (
    <SheetForm save="Publicar" busy="Publicando" written={written} onSave={publish}
      ask={missing ? undefined : { question: `Sale ahora mismo en ${PLACES[where]}, con ${withVideo ? 'el video' : plural(media.length, 'foto', 'fotos')}. ¿La publicamos?`, yes: 'Sí, publicar' }}>
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><span className="font-medium">{subject?.name ?? 'Una publicación tuya'}</span><button type="button" onClick={() => { setKind('repuesto'); setChoosing(true); }} className={LINK}>Cambiar</button></p>
      {(!!subject?.video || draft.own) && <Choice label="Qué lleva" options={[{ value: 'fotos', label: 'Fotos' }, { value: 'video', label: 'Video' }]} value={withVideo ? 'video' : 'fotos'} onChange={(value) => change({ withVideo: value === 'video' })} />}
      {withVideo ? <VideoField url={video} onChange={(url) => change({ video: url })} />
        : <PartPhotos images={photos} most={MOST_PHOTOS} invent={false} onChange={(images) => change({ photos: images })} onAdd={(more) => change((current) => ({ photos: [...current.photos, ...more].slice(0, MOST_PHOTOS) }))} />}
      <div>
        <Field label="Texto"><textarea rows={8} maxLength={5000} value={caption} onChange={({ target }) => change({ caption: target.value })} className={`${FIELD} py-2.5 leading-relaxed`} /></Field>
        <div className="mt-2 flex flex-wrap gap-2">
          {subject && <button type="button" disabled={writing.busy} onClick={write} className={SECONDARY}><Sparkles aria-hidden="true" className="size-4" />{writing.busy ? 'Escribiendo' : 'Escribirlo con IA'}</button>}
          {!!before && before !== caption && <button type="button" onClick={() => { change({ caption: before }); setBefore(undefined); }} className={SECONDARY}>Volver al texto anterior</button>}
        </div>
        <Outcome problem={writing.problem} done={writing.done} />
      </div>
      <div>
        <p className="mb-1 font-medium">Dónde sale</p>
        {connection.instagram ? <Choice label="Dónde sale" options={(Object.keys(PLACES) as Platform[]).map((value) => ({ value, label: PLACES[value] }))} value={where} onChange={(value) => change({ platform: value })} />
          : <p className="text-(--soft)">En tu página de Facebook. Instagram no está conectado.</p>}
      </div>
    </SheetForm>
  );
}
