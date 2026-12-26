import { Plus } from 'lucide-react';
import { ASSISTANT, codeState, codeWords, usedWords, type PanelCodes } from '@/lib/panel/codes';
import { Card, Empty, Pill, Rows, SECONDARY } from '../ui/kit';

interface Props { data: PanelCodes; now: number; canEdit: boolean; onOpen: (what: 'codigo' | 'vendedor', id: string) => void }

/** The codes that lower a purchase, and the ones that say who brought it. */
export default function CodeLists({ data: { promotions, sellers }, now, canEdit, onOpen }: Props) {
  const add = (what: 'codigo' | 'vendedor', label: string) => canEdit && <button type="button" onClick={() => onOpen(what, 'nuevo')} className={SECONDARY}><Plus aria-hidden="true" className="size-4" />{label}</button>;
  const opens = (what: 'codigo' | 'vendedor', id: string) => canEdit ? { onOpen: () => onOpen(what, id) } : {};
  return (
    <div className="grid gap-4">
      {!canEdit && <p className="text-sm text-(--soft)">Solo el administrador principal puede crear códigos o cambiarlos.</p>}
      <Card title="Códigos de descuento" text="El comprador lo escribe al pagar. No se suma a un repuesto que ya está en oferta." action={add('codigo', 'Nuevo código')}>
        {promotions.length ? <Rows rows={promotions.map((code) => {
          const { label, tone } = codeState(code, now);
          return { key: code.id, ...opens('codigo', code.id), title: code.code, side: <Pill tone={tone}>{label}</Pill>, note: <>{codeWords(code)}. {usedWords(code)}.{code.description && <span className="block">{code.description}</span>}</> };
        })} /> : <Empty title="No hay códigos de descuento">Sirven para agradecer una compra o para saber si un anuncio trae ventas.</Empty>}
      </Card>
      <Card title="Vendedores" text="Su código no descuenta: anota quién trajo la venta." action={add('vendedor', 'Nuevo vendedor')}>
        {sellers.length ? <Rows rows={sellers.map((seller) => ({ key: seller.id, ...opens('vendedor', seller.id), title: seller.name, side: seller.code, note: <>{usedWords(seller)}.{seller.code === ASSISTANT && ' Es el del asistente de la página y de WhatsApp.'}</> }))} />
          : <Empty title="No hay vendedores">Dale un código a quien vende por ti y verás aquí sus pedidos.</Empty>}
      </Card>
    </div>
  );
}
