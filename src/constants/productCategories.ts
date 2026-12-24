export const PRODUCT_CATEGORIES = [
  "cilindros",
  "llantas",
  "frenos",
  "aceites_lubricantes",
  "filtros",
  "baterias",
  "transmision",
  "kit_arrastre",
  "suspension",
  "escape",
  "electrico",
  "iluminacion",
  "carenaje",
  "accesorios",
  "motor",
  "refrigeracion",
] as const;

export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number];

export const PRODUCT_CATEGORY_LABELS: Record<ProductCategory, string> = {
  cilindros: "Cilindros",
  llantas: "Llantas",
  frenos: "Frenos",
  aceites_lubricantes: "Aceites y lubricantes",
  filtros: "Filtros",
  baterias: "Baterías",
  transmision: "Transmisión",
  kit_arrastre: "Kit de arrastre",
  suspension: "Suspensión",
  escape: "Escape",
  electrico: "Sistema eléctrico",
  iluminacion: "Iluminación",
  carenaje: "Carenaje",
  accesorios: "Accesorios",
  motor: "Motor",
  refrigeracion: "Sistema de refrigeración",
};

export const PRODUCT_CATEGORY_OPTIONS = PRODUCT_CATEGORIES.map((value) => ({
  value,
  label: PRODUCT_CATEGORY_LABELS[value],
}));

export const PRODUCT_CATEGORY_DESCRIPTIONS: Record<ProductCategory, string> = {
  cilindros: "Cilindros y kits para recuperar potencia y compresión del motor.",
  llantas: "Llantas para calle y trabajo con medidas y labrado según tu moto.",
  frenos: "Pastillas, discos y bandas para frenado seguro en todo momento.",
  aceites_lubricantes: "Aceites, líquidos y lubricantes para mantenimiento preventivo.",
  filtros: "Filtros de aire, aceite y combustible para mejor rendimiento del motor.",
  baterias: "Baterías de arranque con diferentes capacidades y tecnología.",
  transmision: "Piezas de transmisión para respuesta estable y menor desgaste.",
  kit_arrastre: "Cadenas, coronas y piñones para reemplazo completo del arrastre.",
  suspension: "Amortiguadores y partes de suspensión para confort y estabilidad.",
  escape: "Sistemas y repuestos de escape para flujo eficiente y sonido controlado.",
  electrico: "Reguladores, bobinas, estatores y repuestos del sistema eléctrico.",
  iluminacion: "Farolas, bombillos y luces LED para mejor visibilidad.",
  carenaje: "Plásticos, tapas y piezas de carrocería para restauración estética.",
  accesorios: "Accesorios funcionales para personalizar y proteger tu moto.",
  motor: "Repuestos y componentes internos del motor para mantenimiento y reparación.",
  refrigeracion: "Radiadores, termostatos, mangueras y partes del sistema de refrigeración.",
};

export function isProductCategory(value: string): value is ProductCategory {
  return PRODUCT_CATEGORIES.includes(value as ProductCategory);
}

/** Dirección del catálogo con una categoría, o con todas, y los demás filtros que ya estaban puestos. */
export function catalogHref(category: string, filters: URLSearchParams): string {
  const rest = new URLSearchParams(filters);
  rest.delete('category');
  const query = rest.toString();
  return (isProductCategory(category) ? `/products/category/${category}` : '/products') + (query && `?${query}`);
}

export function getProductCategoryLabel(category: string): string {
  if (isProductCategory(category)) return PRODUCT_CATEGORY_LABELS[category];
  return category
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function getProductCategoryDescription(category: string): string | null {
  if (!isProductCategory(category)) return null;
  return PRODUCT_CATEGORY_DESCRIPTIONS[category];
}
