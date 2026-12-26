'use client';

import { useId, useState, type FormEvent } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { afterLogin } from '@/config/adminMenu';
import { useAuth } from '@/context/AuthContext';
import type { AdminSessionUser } from '@/types/auth';
import { Field, FIELD, FOCUS, LINK, Outcome, PRIMARY } from '../ui/kit';
import { useAction } from '../ui/usePanelData';

export default function AdminLoginPage() {
  const { setUser } = useAuth(), router = useRouter();
  const { busy, problem, run } = useAction(), [visible, show] = useState(false), password = useId();

  const enter = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const body = JSON.stringify(Object.fromEntries(new FormData(event.currentTarget)));
    void run(async () => {
      const response = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body }).catch(() => { throw new Error('No hay conexión con la tienda. Revisa tu internet.'); });
      const answer = await response.json().catch(() => null) as { user: AdminSessionUser; error?: string } | null;
      if (!response.ok || !answer) throw new Error(answer?.error ?? 'No se pudo entrar. Intenta otra vez.');
      setUser(answer.user);
      router.replace(afterLogin(window.location.search));
      router.refresh();
    });
  };

  return (
    <div className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full max-w-sm">
        <Image src="/logo.png" alt="" width={72} height={72} priority className="mx-auto size-18 rounded-full object-cover" />
        <h1 className="mt-4 text-center text-2xl font-bold tracking-tight">Panel de Taller A&amp;R</h1>
        <form onSubmit={enter} className="mt-6 grid gap-4 rounded-2xl border border-(--line) bg-(--card) p-5 sm:p-6">
          <Field label="Correo"><input name="email" type="email" autoComplete="username" required autoFocus className={FIELD} /></Field>
          <div className="relative">
            <label htmlFor={password} className="mb-1 block text-sm font-medium">Contraseña</label>
            <input id={password} name="password" autoComplete="current-password" type={visible ? 'text' : 'password'} required className={`${FIELD} pr-20`} />
            <button type="button" aria-pressed={visible} onClick={() => show(!visible)} className={`absolute bottom-0 right-0 min-h-11 rounded-xl px-4 text-sm font-semibold text-(--link) ${FOCUS}`}>Ver</button>
          </div>
          <button type="submit" disabled={busy} className={PRIMARY}>{busy ? 'Entrando…' : 'Entrar'}</button>
          {problem && <div className="-mt-3"><Outcome problem={problem} /></div>}
        </form>
        <p className="mt-5 text-center text-sm"><Link href="/" className={LINK}>Volver a la tienda</Link></p>
      </div>
    </div>
  );
}
