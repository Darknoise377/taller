'use client';

import { useEffect, useId, useState, type ReactNode } from 'react';
import { ExternalLink, Sparkles } from 'lucide-react';
import { getProductCategoryLabel, isProductCategory, PRODUCT_CATEGORY_OPTIONS } from '@/constants/productCategories';
import { listingState, type CatalogueItem } from '@/lib/panel/catalogue';
import { profitWords, suggestedPrice, type PartDraft, type ShippingRule } from '@/lib/panel/partForm';
import { loadPublicStoreSettings } from '@/lib/store/publicSettings';
import { formatCurrency } from '@/utils/formatCurrency';
import { Pesos, Units, Words } from '../ui/inputs';
import { Choice, Field, FIELD, FOCUS, LINK, Outcome, Pill, PRIMARY, Problem, SECONDARY } from '../ui/kit';
import { askPanel, useAction } from '../ui/usePanelData';
import VideoField from '../ui/VideoField';
import PartPhotos from './PartPhotos';

/** What changed, or how to change what the form has when it arrives. */
export type DraftChange = Partial<PartDraft> | ((now: PartDraft) => Partial<PartDraft>);
interface Props {
  draft: PartDraft;
  isNew: boolean;
  problems: Partial<Record<keyof PartDraft, string>>;
  listing?: CatalogueItem['listing'];
  /** What other parts already say, so each thing is always written the same. */
  brands: string[];
  motorcycles: string[];
  onChange: (change: DraftChange) => void;
}

const SUMMARY = `w-fit cursor-pointer rounded font-semibold text-(--link) ${FOCUS}`;
const Box = ({ children }: { children: ReactNode }) => <section className="grid gap-4 border-t border-(--line) pt-5">{children}</section>;

/** The price that leaves what somebody wants to earn. */
function PriceHelp({ cost, onUse }: { cost: number; onUse: (price: number) => void }) {
  const [share, setShare] = useState(30), [rule, setRule] = useState<ShippingRule>({ average: 0, freeFrom: Infinity, always: false });
  useEffect(() => {
    void loadPublicStoreSettings().then((settings) => {
      const rules = settings?.shippingRules, rates = rules?.regions.map(({ baseRate }) => baseRate) ?? [];
      if (rules && rates.length) setRule({ average: Math.round(rates.reduce((total, rate) => total + rate, 0) / rates.length / 100) * 100, freeFrom: rules.freeShippingThreshold, always: rules.freeShippingAll });
    }).catch(() => { /* Without the rules, the price covers the cost alone. */ });
  }, []);
  const { price, shipping, profit } = suggestedPrice(cost, share, rule);
  return (
    <div className="mt-2 rounded-xl bg-(--faint) p-3.5">
      <p className="mb-2 font-medium">Quiero que me quede este porcentaje del precio</p>
      <Choice label="Porcentaje del precio que te queda" options={[20, 25, 30, 35, 40, 50].map((value) => ({ value, label: `${value} %` }))} value={share} onChange={setShare} />
      <p className="mt-3 text-lg font-semibold">Véndelo a {formatCurrency(price)}</p>
      <p className="text-(--soft)">{shipping ? `Cubre el costo y ${formatCurrency(shipping)} de envío, que a ese precio pagas tú, y te deja ${formatCurrency(profit)}.` : `Cubre el costo y te deja ${formatCurrency(profit)}. El envío lo paga quien compra.`} No cuenta la comisión de Wompi.</p>
      <button type="button" onClick={() => onUse(price)} className={`${SECONDARY} mt-3`}>Usar este precio</button>
    </div>
  );
}

interface Known { name?: string; description?: string; category?: string; brand?: string; tags?: string[]; sizes?: string[]; confidence?: 'high' | 'medium' | 'low'; notes?: string }
const SURE = { high: 'La IA lo reconoce bien.', medium: 'La IA no está del todo segura: revísalo.', low: 'La IA lo está suponiendo: compáralo con el repuesto en la mano.' };

/** What the assistant knows about a reference. It only fills what is empty. */
function Lookup({ reference, onUse }: { reference: string; onUse: (change: DraftChange) => void }) {
  const [known, setKnown] = useState<Known>(), looking = useAction();
  const look = () => void looking.run(async () => { setKnown(undefined); setKnown(await askPanel<Known>('/api/admin/products/lookup-sku', { method: 'POST', body: JSON.stringify({ reference }) })); });
  const use = ({ name, description, category, brand, tags = [], sizes = [] }: Known) => {
    onUse((now) => ({
      name: now.name || name || '', description: now.description || description || '', brand: now.brand || brand || '', category: now.category || (category && isProductCategory(category) ? category : ''),
      tags: now.tags.length ? now.tags : tags, sizes: now.sizes.length ? now.sizes : sizes,
    }));
    setKnown(undefined);
  };
  return (
    <div>
      <button type="button" disabled={!reference || looking.busy} onClick={look} className={SECONDARY}><Sparkles aria-hidden="true" className="size-4" />{looking.busy ? 'Buscando la referencia' : 'Buscar la referencia con IA'}</button>
      <Outcome problem={looking.problem} />
      {known && (
        <div role="status" className="mt-3 rounded-xl bg-(--faint) p-3.5">
          <p className="font-semibold">{known.name ?? 'Sin nombre'}</p>
          <p className="text-(--soft)">{[known.brand, known.category && getProductCategoryLabel(known.category), known.sizes?.join(', ')].filter(Boolean).join('. ')}</p>
          <p className="mt-2">{SURE[known.confidence ?? 'low']} {known.notes}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => use(known)} className={PRIMARY}>Llenar lo que está vacío</button>
            <button type="button" onClick={() => setKnown(undefined)} className={SECONDARY}>No es ese</button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Everything that a part says of itself, from what is always needed to what is rarely touched. */
export default function PartFields({ draft, isNew, problems, listing, brands, motorcycles, onChange }: Props) {
  const writing = useAction(), [before, setBefore] = useState<string>(), id = useId(), state = listingState(listing), open = !!listing && listing.status !== 'CLOSED';
  const text = (field: 'name' | 'brand' | 'sku' | 'diagramNumber', maxLength = 200) => ({ name: field, value: draft[field], maxLength, autoComplete: 'off', 'aria-invalid': problems[field] ? true : undefined, className: FIELD, onChange: ({ target }: { target: HTMLInputElement }) => onChange({ [field]: target.value }) });
  const profit = profitWords(draft.price, draft.cost);

  const describe = () => void writing.run(async () => {
    const { name, category, brand, sku, tags } = draft;
    const { description } = await askPanel<{ description: string }>('/api/admin/products/generate-description', { method: 'POST', body: JSON.stringify({ name: name.trim(), category, brand, sku, tags }) });
    setBefore(draft.description);
    onChange({ description });
    return 'Lista. Léela antes de guardar: lo que diga es lo que le prometes a quien compra.';
  });

  return (
    <div className="grid gap-5 text-sm">
      <PartPhotos images={draft.images} problem={problems.images} onChange={(images) => onChange({ images })} onAdd={(more) => onChange((now) => ({ images: [...now.images, ...more].slice(0, 5) }))} />
      <Box>
        <Field label="Nombre" problem={problems.name} hint={isNew ? 'Qué es y para qué moto: «Disco de freno delantero Pulsar NS 200».' : undefined}><input {...text('name')} /></Field>
        <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
          <Field label="Precio" problem={problems.price}><Pesos name="price" value={draft.price} aria-invalid={problems.price ? true : undefined} onChange={(price) => onChange({ price })} /></Field>
          <Field label="Costo"><Pesos name="cost" value={draft.cost} placeholder="Lo que pagaste" onChange={(cost) => onChange({ cost })} /></Field>
          <div className="col-span-2 sm:col-span-1">
            <label htmlFor={`${id}-unidades`} className="mb-1 block font-medium">Unidades</label>
            <Units id={`${id}-unidades`} name="stock" what="las unidades" value={draft.stock} aria-invalid={problems.stock ? true : undefined} onChange={(stock) => onChange({ stock })} />
            <Problem>{problems.stock}</Problem>
          </div>
        </div>
        <div>
          <p role="status" className={draft.price && draft.cost && draft.cost > draft.price ? 'font-medium text-(--bad)' : 'text-(--soft)'}>{profit ?? 'Con el costo sabes cuánto te queda en cada venta. Solo lo ves tú.'}</p>
          {!!draft.cost && <Details summary="Calcular el precio desde el costo"><PriceHelp cost={draft.cost} onUse={(price) => onChange({ price })} /></Details>}
        </div>
      </Box>
      <Box>
        <div className="grid gap-x-3 gap-y-4 sm:grid-cols-3">
          <Field label="Categoría" problem={problems.category}>
            <select name="category" value={draft.category} aria-invalid={problems.category ? true : undefined} onChange={({ target }) => onChange({ category: target.value })} className={FIELD}>
              {!draft.category && <option value="">Elige una</option>}
              {PRODUCT_CATEGORY_OPTIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
            </select>
          </Field>
          <Field label="Marca"><input {...text('brand', 60)} list={`${id}-marcas`} /></Field>
          <Field label="Referencia"><input {...text('sku', 60)} placeholder="Código del fabricante" /></Field>
        </div>
        <datalist id={`${id}-marcas`}>{brands.map((brand) => <option key={brand} value={brand} />)}</datalist>
        <Lookup reference={draft.sku.trim()} onUse={onChange} />
        <Words label="Motos que le sirven" hint="Con ellas te encuentran en la búsqueda y en las páginas de cada moto. Escribe una y presiona Enter." values={draft.sizes} options={motorcycles} onChange={(sizes) => onChange({ sizes })} />
      </Box>
      <Box>
        <div>
          <Field label="Descripción" problem={problems.description}><textarea name="description" rows={5} maxLength={5000} value={draft.description} aria-invalid={problems.description ? true : undefined} onChange={({ target }) => onChange({ description: target.value })} className={`${FIELD} py-2.5 leading-relaxed`} /></Field>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" disabled={!draft.name.trim() || writing.busy} onClick={describe} className={SECONDARY}><Sparkles aria-hidden="true" className="size-4" />{writing.busy ? 'Escribiendo' : 'Escribirla con IA'}</button>
            {!!before && before !== draft.description && <button type="button" onClick={() => { onChange({ description: before }); setBefore(undefined); }} className={SECONDARY}>Volver a la anterior</button>}
          </div>
          <Outcome problem={writing.problem} done={writing.done} />
        </div>
      </Box>
      <Box>
        <div>
          <h3 className="mb-1.5 font-medium">Mercado Libre</h3>
          {open ? <>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1"><Pill tone={state.tone}>{state.label}</Pill>{listing.link && <a href={listing.link} target="_blank" rel="noopener" className={`inline-flex items-center gap-1 ${LINK}`}>Ver la publicación<ExternalLink aria-hidden="true" className="size-3.5" /></a>}</p>
            <p className="mt-1.5 text-(--soft)">Al guardar, el precio y las unidades cambian también allá.</p>
          </> : (
            <label className="flex min-h-11 cursor-pointer items-center gap-3"><input type="checkbox" checked={draft.meliExport} onChange={({ target }) => onChange({ meliExport: target.checked })} className={`size-5 shrink-0 accent-(--brand) ${FOCUS}`} />
              <span>Quiero venderlo en Mercado Libre<span className="block text-(--soft)">Queda en la lista por publicar. Sale cuando lo publiques desde el módulo de Mercado Libre.</span></span></label>
          )}
        </div>
      </Box>
      <Box>
        <details>
          <summary className={SUMMARY}>Colores, palabras de búsqueda y video</summary>
          <div className="mt-4 grid gap-4">
            <Words label="Colores" values={draft.colors} onChange={(colors) => onChange({ colors })} />
            <Words label="Otras palabras para encontrarlo" hint="Cómo más lo llaman: «chapetas», «bandas», «zapatas»." values={draft.tags} onChange={(tags) => onChange({ tags })} />
            <Field label="Número en el despiece" hint="El que tiene en el plano de la moto."><input {...text('diagramNumber', 60)} /></Field>
            <VideoField url={draft.videoUrl} onChange={(videoUrl) => onChange({ videoUrl })} />
          </div>
        </details>
      </Box>
    </div>
  );
}

/** What is only prepared when somebody opens it. */
function Details({ summary, children }: { summary: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return <details className="mt-1.5" onToggle={(event) => setOpen(event.currentTarget.open)}><summary className={SUMMARY}>{summary}</summary>{open && children}</details>;
}
