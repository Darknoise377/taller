'use client';

import { useState } from 'react';
import { ASSISTANT, type PanelSeller } from '@/lib/panel/codes';
import { Field, FIELD } from '../ui/kit';
import SheetForm from '../ui/SheetForm';

interface Props { seller?: PanelSeller; onSave: (seller: { name: string; code: string }) => Promise<unknown>; onDelete: () => Promise<unknown> }

export default function SellerForm({ seller: saved, onSave, onDelete }: Props) {
  const [name, setName] = useState(saved?.name ?? ''), [code, setCode] = useState(saved?.code ?? ''), robot = saved?.code === ASSISTANT;
  const orders = saved?.orders ?? 0, question = orders ? `${orders === 1 ? 'Su pedido queda' : `Sus ${orders} pedidos quedan`} sin vendedor. No se puede deshacer.` : 'Su código dejará de funcionar. No se puede deshacer.';
  return (
    <SheetForm save={saved ? 'Guardar el vendedor' : 'Crear el vendedor'} onSave={() => onSave({ name, code })} remove={saved && !robot ? { question, yes: 'Sí, eliminarlo', onYes: onDelete } : undefined}>
      <Field label="Nombre" hint="El comprador lo ve cuando escribe el código."><input value={name} onChange={({ target }) => setName(target.value)} required maxLength={80} autoComplete="off" className={FIELD} /></Field>
      <Field label="Código" hint={robot ? 'Con él se anotan las ventas del asistente, por eso no se cambia.' : 'El comprador lo escribe al pagar.'}>
        <input value={code} onChange={({ target }) => setCode(target.value.toUpperCase().replace(/\s/g, ''))} disabled={robot} required minLength={3} maxLength={30} autoComplete="off" autoCapitalize="characters" spellCheck={false} className={`${FIELD} font-semibold disabled:bg-(--faint) disabled:text-(--soft)`} />
      </Field>
    </SheetForm>
  );
}
