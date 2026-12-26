import { TriangleAlert } from 'lucide-react';
import type { CatalogueItem } from '@/lib/panel/catalogue';
import { offerNotes, offerState, offerWords, type PanelOffer } from '@/lib/panel/offers';
import { Card, Empty, Pill, Rows } from '../ui/kit';

const GROUPS = [{ id: 'en-curso', title: 'En curso' }, { id: 'programada', title: 'Programadas' }, { id: 'terminada', title: 'Terminadas y apagadas' }] as const;

export default function OfferList({ offers, parts, now, onOpen }: { offers: PanelOffer[]; parts: CatalogueItem[]; now: number; onOpen: (id: string) => void }) {
  if (!offers.length) return <Empty title="Aún no hay ofertas">Baja el precio de unos repuestos por unos días: en la tienda se ve el precio de antes y el de ahora.</Empty>;
  const known = offers.map((offer) => ({ offer, state: offerState(offer, now) }));
  return (
    <div className="grid gap-4">
      {GROUPS.map(({ id, title }) => {
        const inside = known.filter(({ state }) => state.id === id);
        return inside.length > 0 && (
          <Card key={id} title={title}>
            <Rows rows={inside.map(({ offer, state }) => ({
              key: offer.id, onOpen: () => onOpen(offer.id), title: offer.name, side: <Pill tone={state.tone}>{state.label}</Pill>,
              note: <>{offerWords(offer)}{offerNotes(offer, parts, now).map((note) => <span key={note} className="mt-1 flex gap-1.5 text-(--warn)"><TriangleAlert aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />{note}</span>)}</>,
            }))} />
          </Card>
        );
      })}
    </div>
  );
}
