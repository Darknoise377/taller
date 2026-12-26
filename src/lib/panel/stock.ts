export interface StockPart { id: string; name: string; stock: number; price: number; cost: number | null; brand: string | null; createdAt: Date }

const known = (cost: number | null) => cost !== null && cost > 0;

/** Sold out and still wanted, or sold at a pace that what is left does not cover. The most sold first, then the most opened. */
export function toBuy<T extends StockPart>(parts: T[], sold: Map<string, number>, views: Map<string, number>) {
  return parts.map((part) => ({ ...part, sold: sold.get(part.id) ?? 0, views: views.get(part.id) ?? 0 }))
    .filter((part) => part.stock > 0 ? part.sold >= part.stock : part.sold > 0 || part.views > 0)
    .sort((a, b) => b.sold - a.sold || b.views - a.views);
}

/** What takes money from the shop and does not leave: nothing sold since that day. At cost when it is known, otherwise at its price. */
export function stillParts<T extends StockPart>(parts: T[], lastSold: Map<string, number>, views: Map<string, number>, since: number) {
  return parts.filter((part) => part.stock > 0 && Math.max(part.createdAt.getTime(), lastSold.get(part.id) ?? 0) < since)
    .map((part) => ({ ...part, money: part.stock * (known(part.cost) ? part.cost! : part.price), views: views.get(part.id) ?? 0 }))
    .sort((a, b) => b.money - a.money);
}

export function stockValue(parts: StockPart[]) {
  const costed = parts.filter(({ cost }) => known(cost));
  const sum = (list: StockPart[], value: (part: StockPart) => number) => list.reduce((total, part) => total + value(part), 0);
  return {
    parts: parts.length,
    units: sum(parts, ({ stock }) => stock),
    atPrice: sum(parts, ({ stock, price }) => stock * price),
    atCost: sum(costed, ({ stock, cost }) => stock * cost!),
    costed: costed.length,
    soldOut: parts.filter(({ stock }) => stock <= 0).length,
    withoutCost: parts.length - costed.length,
    withoutBrand: parts.filter(({ brand }) => !brand?.trim()).length,
  };
}
