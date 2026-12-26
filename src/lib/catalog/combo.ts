interface ComboParts {
  price: number;
  stock: number;
  items: { quantity: number; product: { price: number; stock: number } }[];
}

/** What a combo saves today and how many can be put together: its parts change of price and are also sold apart. */
export function comboOffer({ price, stock, items }: ComboParts) {
  const apart = items.reduce((sum, { quantity, product }) => sum + quantity * product.price, 0);
  return {
    /** The price of its parts one by one. The same as the combo when there is nothing to save. */
    originalPrice: Math.max(price, apart),
    stock: Math.min(stock, ...items.map(({ quantity, product }) => Math.floor(product.stock / quantity))),
  };
}
