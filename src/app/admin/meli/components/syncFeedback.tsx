'use client';

import { Alert } from 'antd';

export type SyncFailure = { productId?: string; comboId?: string; name: string; error: string };
export type SyncAnswer = { action: string; text?: 'approved' | 'added' | 'kept'; notice?: string };

const TEXTS = {
  approved: 'Precio, existencias y descripción aprobada actualizados en MeLi.',
  added: 'Precio y existencias actualizados. Se agregó la descripción que faltaba.',
  kept: 'Precio y existencias actualizados. El texto publicado se conservó: para cambiarlo, usa Ver ficha.',
};

export function syncedMessage({ action, text, notice }: SyncAnswer): { type: 'success' | 'warning'; content: string; duration: number } {
  if (notice) return { type: 'warning', content: notice, duration: 10 };
  return { type: 'success', content: action === 'published' ? 'Publicado en Mercado Libre.' : TEXTS[text ?? 'kept'], duration: 6 };
}

/** Lo que no se pudo sincronizar, con su motivo y el acceso a la ficha para corregirlo. */
export function SyncErrors({ errors, clear, openSheet }: { errors: SyncFailure[]; clear: () => void; openSheet: (key: string) => void }) {
  if (!errors.length) return null;
  return <Alert type="warning" showIcon closable onClose={clear}
    message={errors.length === 1 ? 'Una publicación no se sincronizó' : errors.length + ' publicaciones no se sincronizaron'}
    description={<ul className="mq-errors">{errors.map(({ productId, comboId, name, error }) => <li key={productId ?? comboId}>
      <button type="button" onClick={() => openSheet(productId ? 'product:' + productId : 'combo:' + comboId)}>{name}</button>
      <span>{error}</span>
    </li>)}</ul>}/>;
}
