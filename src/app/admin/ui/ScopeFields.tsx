'use client';

import { PRODUCT_CATEGORY_OPTIONS } from '@/constants/productCategories';
import type { CatalogueItem } from '@/lib/panel/catalogue';
import type { Scope } from '@/lib/panel/offers';
import { profitWords } from '@/lib/panel/partForm';
import { formatCurrency } from '@/utils/formatCurrency';
import { Choice, Field, FIELD } from './kit';
import PartsField from './PartsField';
import { Check } from './SheetForm';

/** From 1 to 90: more than that is almost always a slip of the finger. */
export const Percentage = ({ value, onChange }: { value: number; onChange: (value: number) => void }) => (
  <Field label="Porcentaje" className="max-w-40">
    <span className="relative block">
      <input inputMode="numeric" autoComplete="off" required value={value || ''} onChange={({ target }) => onChange(Math.min(90, Number(target.value.replace(/\D/g, '').slice(0, 2))))} className={`${FIELD} pr-8! tabular-nums`} />
      <span aria-hidden="true" className="absolute inset-y-0 right-3 grid place-items-center text-(--soft)">%</span>
    </span>
  </Field>
);

interface Props {
  scope: Scope;
  parts: CatalogueItem[];
  onChange: (changes: Partial<Scope>) => void;
  /** How everything is called: a code also lowers the combos. */
  all?: string;
  /** «con la oferta»: what gives the new price. */
  what: string;
  priceOf: (part: CatalogueItem) => number;
}

/** What a discount lowers: some parts, whole categories or everything. */
export default function ScopeFields({ scope, parts, onChange, all = 'Toda la tienda', what, priceOf }: Props) {
  const { appliesTo, targetCategories, targetProductIds } = scope;
  return (
    <>
      <div>
        <p className="mb-1.5 font-medium">En qué</p>
        <Choice label="En qué se aplica" value={appliesTo} onChange={(value) => onChange({ appliesTo: value })} options={[{ value: 'PRODUCT', label: 'Unos repuestos' }, { value: 'CATEGORY', label: 'Categorías' }, { value: 'ALL', label: all }]} />
      </div>
      {appliesTo === 'CATEGORY' && (
        <fieldset className="grid grid-cols-2 gap-x-4 sm:grid-cols-3">
          <legend className="mb-1.5 font-medium">Categorías</legend>
          {PRODUCT_CATEGORY_OPTIONS.map(({ value, label }) => <Check key={value} label={label} checked={targetCategories.includes(value)} onChange={(checked) => onChange({ targetCategories: checked ? [...targetCategories, value] : targetCategories.filter((other) => other !== value) })} />)}
        </fieldset>
      )}
      {appliesTo === 'PRODUCT' && (
        <PartsField ids={targetProductIds} parts={parts} onAdd={({ id }) => onChange({ targetProductIds: [...targetProductIds, id] })} onDrop={(id) => onChange({ targetProductIds: targetProductIds.filter((other) => other !== id) })}>
          {(part) => <>
            <p className="tabular-nums text-(--soft)">Normal {formatCurrency(part.price)}, {what} <strong className="text-(--ink)">{formatCurrency(priceOf(part))}</strong></p>
            <p className="mt-1 text-(--soft)">{profitWords(priceOf(part), part.cost ?? null)}</p>
          </>}
        </PartsField>
      )}
    </>
  );
}
