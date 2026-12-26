'use client';

import { useState, type ReactNode } from 'react';
import { Copy, ExternalLink, Sparkles } from 'lucide-react';
import { shortName } from '@/lib/catalog/partName';
import { listingState, type CatalogueItem } from '@/lib/panel/catalogue';
import { endOfDay, lastDay } from '@/lib/panel/codes';
import { canBuild, comboCost, comboNotes, comboWords, LISTING_TYPES, priceApart, withParts, type ComboPiece, type PanelCombo } from '@/lib/panel/combos';
import { profitWords } from '@/lib/panel/partForm';
import { formatCurrency } from '@/utils/formatCurrency';
import { DEFAULT_TITLE_LIMIT, hasForbiddenWords, sanitizeComboTitle } from '@/utils/meliSanitizer';
import PartPhotos from '../products/PartPhotos';
import { Pesos, Units } from '../ui/inputs';
import { Field, FIELD, LINK, Outcome, Pill, Problem, SECONDARY } from '../ui/kit';
import PartsField from '../ui/PartsField';
import SheetForm, { Check, Warnings } from '../ui/SheetForm';
import { useDraft } from '../ui/useDraft';
import { askPanel, useAction } from '../ui/usePanelData';

/** What the form writes. An amount may be empty while it is being written. */
export interface ComboDraft {
  name: string; description: string; price: number | null; stock: number | null; images: string[]; items: ComboPiece[]; expiresAt: string | null; surpriseGift: { giftName: string; hint: string | null } | null;
  isActive: boolean; isFeatured: boolean; meliExport: boolean; meliTitle: string | null; meliListingType: string;
}
interface Props {
  /** Without it, the combo is new. */
  combo?: PanelCombo;
  parts: CatalogueItem[];
  onSave: (changes: Partial<ComboDraft>) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
  onCopy: () => Promise<unknown>;
}

const NEW: ComboDraft = { name: '', description: '', price: null, stock: null, images: [], items: [], expiresAt: null, surpriseGift: null, isActive: true, isFeatured: false, meliExport: false, meliTitle: null, meliListingType: LISTING_TYPES[0].value };
const draftOf = ({ name, description, price, stock, images, items, expiresAt, surpriseGift, isActive, isFeatured, meliExport, meliTitle, meliListingType }: PanelCombo): ComboDraft => ({
  name, description, price, stock, images, items: items.map(({ productId, quantity }) => ({ productId, quantity })), expiresAt, surpriseGift, isActive, isFeatured, meliExport, meliTitle, meliListingType,
});
const LESS = [5, 10, 15, 20];

const Box = ({ children }: { children: ReactNode }) => <div className="grid gap-4 border-t border-(--line) pt-5">{children}</div>;

export default function ComboForm({ combo: saved, parts, onSave, onDelete, onCopy }: Props) {
  const [base] = useState(() => saved ? draftOf(saved) : NEW), { value: draft, edited, change, written } = useDraft(`combo ${saved?.id ?? 'nuevo'}`, base);
  const writing = useAction(), copying = useAction(), [before, setBefore] = useState<string>();
  const { price, stock, surpriseGift: gift } = draft, items = withParts(draft.items, parts), apart = priceApart(items), able = canBuild(items), offer = { price: price ?? 0, items };
  const set = (id: string, quantity: number | null) => change(({ items: all }) => ({ items: all.map((piece) => piece.productId === id ? { ...piece, quantity: quantity ?? 1 } : piece) }));
  const profit = profitWords(price, comboCost(items)), state = listingState(saved?.meliListing && { status: saved.meliListing.status, link: null }), listed = !!saved?.meliListing && saved.meliListing.status !== 'CLOSED';

  const describe = () => void writing.run(async () => {
    const { name, description } = await askPanel<{ name: string; description: string }>('/api/admin/combos/generate-description', { method: 'POST', body: JSON.stringify({ items: items.map(({ quantity, product }) => `${quantity} × ${shortName(product.name, 120)}`), gift: !!gift }) });
    setBefore(draft.description);
    change((now) => ({ description, name: now.name.trim() ? now.name : name }));
    return 'Listo. Léelo antes de guardar: lo que diga es lo que le prometes a quien compra.';
  });

  return (
    <SheetForm save={saved ? 'Guardar los cambios' : 'Crear el combo'} ready={!saved || written.dirty} written={written} onSave={() => onSave(saved ? edited : draft)}
      remove={saved && { question: 'El combo sale de la tienda y no se puede recuperar. Sus repuestos se quedan. Si puede servirte después, apágalo.', yes: 'Sí, eliminar el combo', onYes: onDelete }}>
      <PartPhotos images={draft.images} onChange={(images) => change({ images })} onAdd={(more) => change((now) => ({ images: [...now.images, ...more].slice(0, 5) }))} />
      <Field label="Nombre" hint={saved ? undefined : 'Qué trae y para qué moto: «Kit de arrastre Pulsar NS 200».'}><input value={draft.name} onChange={({ target }) => change({ name: target.value })} maxLength={160} autoComplete="off" className={FIELD} /></Field>

      <Box>
        <h3 className="font-medium">Qué trae</h3>
        <PartsField ids={draft.items.map(({ productId }) => productId)} parts={parts} onAdd={({ id }) => change(({ items: all }) => ({ items: [...all, { productId: id, quantity: 1 }] }))} onDrop={(id) => change(({ items: all }) => ({ items: all.filter(({ productId }) => productId !== id) }))}>
          {({ id, price: each, stock: left }, name) => {
            const quantity = draft.items.find(({ productId }) => productId === id)?.quantity ?? 1;
            return <>
              <p className="tabular-nums text-(--soft)">{formatCurrency(each)} cada uno. {left <= 0 ? 'Agotado' : `Hay ${left}`}</p>
              <div className="mt-2 max-w-48"><Units what={name} aria-label={`Cuántos ${name}`} min={1} value={quantity} onChange={(value) => set(id, value)} /></div>
            </>;
          }}
        </PartsField>
      </Box>

      <Box>
        <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
          <Field label="Precio del combo"><Pesos value={price} onChange={(value) => change({ price: value })} /></Field>
          <div>
            <p className="mb-1 font-medium">Cuántos vendes</p>
            <Units what="los combos" aria-label="Cuántos combos vendes" value={stock} onChange={(value) => change({ stock: value })} />
            {items.length > 0 && <p className="mt-1 text-(--soft)">Con lo que hay se arman {able}.{able > 0 && stock !== able && <> <button type="button" onClick={() => change({ stock: able })} className={LINK}>Poner {able}</button></>}</p>}
          </div>
        </div>
        {apart > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-(--soft)">Menos que por separado:</span>
            {LESS.map((share) => <button key={share} type="button" onClick={() => change({ price: Math.round(apart * (1 - share / 100) / 100) * 100 })} className={`${SECONDARY} min-h-9! px-3!`}>{share}&nbsp;%</button>)}
          </div>
        )}
        <div role="status" className="text-(--soft)">
          {comboWords(offer) && <p className="font-medium text-(--good)">{comboWords(offer)}</p>}
          {profit && (price ?? 0) >= (comboCost(items) ?? 0) && <p>{profit}</p>}
        </div>
        <Warnings notes={comboNotes(offer)} />
        <Field label="Último día" hint={draft.expiresAt ? undefined : 'Sin fecha, se vende hasta que lo apagues.'} className="max-w-60"><input type="date" value={lastDay(draft.expiresAt)} onChange={({ target }) => change({ expiresAt: endOfDay(target.value) })} className={FIELD} /></Field>
      </Box>

      <Box>
        <Check label="Lleva un regalo sorpresa" checked={!!gift} onChange={(on) => change({ surpriseGift: on ? base.surpriseGift ?? { giftName: '', hint: null } : null })} />
        {gift && (
          <div className="grid gap-x-3 gap-y-4 sm:grid-cols-2">
            <Field label="Qué regalo es" hint="Lo ves tú en el pedido, para empacarlo."><input value={gift.giftName} onChange={({ target }) => change({ surpriseGift: { ...gift, giftName: target.value } })} maxLength={120} autoComplete="off" className={FIELD} /></Field>
            <Field label="Una pista para el comprador" hint="Se lee en la página del combo. Puede quedar vacía."><input value={gift.hint ?? ''} onChange={({ target }) => change({ surpriseGift: { ...gift, hint: target.value } })} maxLength={160} autoComplete="off" className={FIELD} /></Field>
          </div>
        )}
      </Box>

      <Box>
        <div>
          <Field label="Descripción"><textarea rows={5} maxLength={5000} value={draft.description} onChange={({ target }) => change({ description: target.value })} className={`${FIELD} py-2.5 leading-relaxed`} /></Field>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={!items.length || writing.busy} onClick={describe} className={SECONDARY}><Sparkles aria-hidden="true" className="size-4" />{writing.busy ? 'Escribiendo' : 'Escribirla con IA'}</button>
            {!!before && before !== draft.description && <button type="button" onClick={() => { change({ description: before }); setBefore(undefined); }} className={SECONDARY}>Volver a la anterior</button>}
          </div>
          <Outcome problem={writing.problem} done={writing.done} />
        </div>
      </Box>

      <Box>
        <Check label="En la tienda" hint="Apagado, nadie lo ve ni lo compra." checked={draft.isActive} onChange={(isActive) => change({ isActive })} />
        <Check label="También en la portada" checked={draft.isFeatured} onChange={(isFeatured) => change({ isFeatured })} />
      </Box>

      <Box>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><h3 className="font-medium">Mercado Libre</h3>{listed && <Pill tone={state.tone}>{state.label}</Pill>}
          {listed && saved.meliListing?.meliPermalink && <a href={saved.meliListing.meliPermalink} target="_blank" rel="noopener" className={`inline-flex items-center gap-1 ${LINK}`}>Ver la publicación<ExternalLink aria-hidden="true" className="size-3.5" /></a>}</div>
        <Check label="Venderlo también en Mercado Libre" checked={draft.meliExport} onChange={(meliExport) => change({ meliExport })}
          hint={listed && !draft.meliExport ? 'Al guardar se cierra su publicación, y una cerrada no se vuelve a abrir.' : draft.meliExport ? 'Al guardar se publica o se actualiza allá, con el precio que cubre su comisión.' : undefined} />
        {draft.meliExport && (
          <div className="grid gap-x-3 gap-y-4 sm:grid-cols-[2fr_1fr]">
            <Field label="Título allá" hint={`Vacío, se usa el de arriba. ${(draft.meliTitle ?? '').length} de ${DEFAULT_TITLE_LIMIT} letras.`}>
              <input value={draft.meliTitle ?? ''} onChange={({ target }) => change({ meliTitle: target.value || null })} maxLength={DEFAULT_TITLE_LIMIT} placeholder={sanitizeComboTitle(draft.name)} autoComplete="off" className={FIELD} />
              {hasForbiddenWords(draft.meliTitle ?? '') && <Problem>Mercado Libre no acepta palabras como «oferta», «promo» o «gratis».</Problem>}
            </Field>
            <Field label="Tipo de publicación"><select value={draft.meliListingType} onChange={({ target }) => change({ meliListingType: target.value })} className={FIELD}>{LISTING_TYPES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</select></Field>
          </div>
        )}
      </Box>

      {saved && (
        <div className="flex flex-wrap gap-2 border-t border-(--line) pt-5">
          <a href={`/combos/${saved.slug}`} target="_blank" rel="noopener" className={SECONDARY}><ExternalLink aria-hidden="true" className="size-4" />Ver en la tienda</a>
          <button type="button" disabled={copying.busy} onClick={() => void copying.run(async () => { await onCopy(); })} className={SECONDARY}><Copy aria-hidden="true" className="size-4" />{copying.busy ? 'Copiando' : 'Hacer uno parecido'}</button>
          <div className="w-full"><Outcome problem={copying.problem} /></div>
        </div>
      )}
    </SheetForm>
  );
}
