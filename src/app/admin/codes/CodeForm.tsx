'use client';

import { useState } from 'react';
import type { CatalogueItem } from '@/lib/panel/catalogue';
import { codeNotes, endOfDay, lastDay, priceWithCode, type PanelCode } from '@/lib/panel/codes';
import { Field, FIELD } from '../ui/kit';
import ScopeFields, { Percentage } from '../ui/ScopeFields';
import SheetForm, { Check, Warnings } from '../ui/SheetForm';

interface Props { code?: PanelCode; parts: CatalogueItem[]; onSave: (code: PanelCode) => Promise<unknown>; onDelete: () => Promise<unknown> }

const NEW: PanelCode = { id: '', code: '', description: '', discount: 10, isActive: true, expiresAt: null, appliesTo: 'ALL', targetCategories: [], targetProductIds: [], orders: 0 };

export default function CodeForm({ code: saved, parts, onSave, onDelete }: Props) {
  const [code, setCode] = useState(saved ?? NEW), change = (changes: Partial<PanelCode>) => setCode((before) => ({ ...before, ...changes }));
  return (
    <SheetForm save={saved ? 'Guardar el código' : 'Crear el código'} onSave={() => onSave(code)} remove={saved && { question: 'Quien lo tenga ya no podrá usarlo. Si puede servirte después, apágalo.', yes: 'Sí, eliminarlo', onYes: onDelete }}>
      <Field label="Código" hint="Corto y fácil de dictar, como MOTO10.">
        <input value={code.code} onChange={({ target }) => change({ code: target.value.toUpperCase().replace(/\s/g, '') })} required minLength={3} maxLength={30} autoComplete="off" autoCapitalize="characters" spellCheck={false} className={`${FIELD} font-semibold`} />
      </Field>
      <Percentage value={code.discount} onChange={(discount) => change({ discount })} />
      <ScopeFields scope={code} parts={parts} onChange={change} all="Toda la compra" what="con el código" priceOf={({ price }) => priceWithCode(code, price)} />
      <Field label="Último día" hint={code.expiresAt ? undefined : 'Sin fecha, sirve hasta que lo apagues.'} className="sm:max-w-60"><input type="date" value={lastDay(code.expiresAt)} onChange={({ target }) => change({ expiresAt: endOfDay(target.value) })} className={FIELD} /></Field>
      <Field label="Para qué es" hint="Es para ti: el comprador no lo ve."><input value={code.description} onChange={({ target }) => change({ description: target.value })} maxLength={160} autoComplete="off" placeholder="Clientes del taller, anuncio de enero" className={FIELD} /></Field>
      <Check label="Encendido" hint="Apagado, la tienda responde que el código no existe." checked={code.isActive} onChange={(isActive) => change({ isActive })} />
      <Warnings notes={codeNotes(code, parts)} />
    </SheetForm>
  );
}
