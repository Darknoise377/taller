'use client';

import { useState } from 'react';
import { PERMISSIONS, type PanelUser, type UserRole } from '@/lib/panel/users';
import { Field, FIELD, FOCUS } from '../ui/kit';
import SheetForm from '../ui/SheetForm';

interface Props {
  /** Without it, the user is new. */
  user?: PanelUser;
  /** Whoever is looking: nobody changes their own permission. */
  own: boolean;
  onSave: (body: { name: string; email: string; role: UserRole; password?: string }) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
}

export default function UserForm({ user, own, onSave, onDelete }: Props) {
  const [name, setName] = useState(user?.name ?? ''), [email, setEmail] = useState(user?.email ?? ''), [role, setRole] = useState<UserRole>(user?.role ?? 'VENDEDOR'), [password, setPassword] = useState('');
  const orders = user?.orders ?? 0, question = `${orders ? `${orders === 1 ? 'Su pedido se conserva' : `Sus ${orders} pedidos se conservan`}, sin cuenta. ` : ''}No se puede deshacer.`;
  return (
    <SheetForm save={user ? 'Guardar el usuario' : 'Crear el usuario'} onSave={() => onSave({ name, email, role, ...(password && { password }) })} remove={user && !own ? { question, yes: 'Sí, eliminarlo', onYes: onDelete } : undefined}>
      <Field label="Nombre"><input value={name} onChange={({ target }) => setName(target.value)} required maxLength={80} autoComplete="off" className={FIELD} /></Field>
      <Field label="Correo" hint="Con él entra."><input type="email" value={email} onChange={({ target }) => setEmail(target.value)} required maxLength={120} autoComplete="off" className={FIELD} /></Field>
      <Field label={user ? 'Contraseña nueva' : 'Contraseña'} hint={user ? 'Déjala vacía para no cambiarla.' : 'De 8 letras o números, o más. Entrégasela en persona o por teléfono.'}>
        <input type="password" value={password} onChange={({ target }) => setPassword(target.value)} required={!user} minLength={8} autoComplete="new-password" className={FIELD} />
      </Field>
      <fieldset disabled={own} className="grid gap-2 disabled:opacity-60">
        <legend className="mb-1.5 font-medium">Qué puede hacer</legend>
        {PERMISSIONS.filter(({ value }) => user || value !== 'CUSTOMER').map(({ value, label, text }) => (
          <label key={value} className="flex cursor-pointer items-start gap-3 rounded-xl border border-(--line) p-3 has-checked:border-(--link) has-checked:bg-(--faint) has-disabled:cursor-default">
            <input type="radio" name="role" checked={role === value} onChange={() => setRole(value)} className={`mt-0.5 size-5 shrink-0 accent-(--brand) ${FOCUS}`} />
            <span><span className="font-medium">{label}</span><span className="block text-(--soft)">{text}</span></span>
          </label>
        ))}
        {own && <p className="text-(--soft)">Tu permiso solo lo cambia otro administrador principal.</p>}
      </fieldset>
    </SheetForm>
  );
}
