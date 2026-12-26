'use client';

import { areaOf, MELI_AREAS, type MeliPart } from '@/lib/panel/meli';
import { Choice, Tabs } from '../../ui/kit';

/** Where one is in Mercado Libre: first what it is about, then which part. `counts` is what waits in each one. */
export default function MeliNav({ part, counts, onGo }: { part: MeliPart; counts: Partial<Record<MeliPart, number>>; onGo: (part: MeliPart) => void }) {
  const area = areaOf(part), parts: readonly { id: MeliPart; label: string }[] = area.parts;
  return (
    <div className="mb-5 grid gap-3">
      <Tabs label="Partes de Mercado Libre" value={area.id} onChange={(id) => onGo(MELI_AREAS.find((one) => one.id === id)!.parts[0].id)} tabs={MELI_AREAS.map(({ id, label }) => ({ id, label }))} />
      {parts.length > 1 && <div><Choice label={`Qué ver en ${area.label}`} value={part} onChange={onGo} options={parts.map(({ id, label }) => ({ value: id, label: counts[id] ? `${label} (${counts[id]})` : label }))} /></div>}
    </div>
  );
}
