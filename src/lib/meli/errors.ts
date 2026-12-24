/** Errores de Mercado Libre explicados para el panel. Sin acceso a la base ni a la red. */

export class MeliApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) { super(message); }
}

type Cause = { code?: string; type?: string; message?: string };
type Names = Record<string, string>;

const NAMES: Names = {
  BRAND: 'Marca', MODEL: 'Modelo', LINE: 'Línea', PART_NUMBER: 'Número de pieza', GTIN: 'Código de barras',
  EMPTY_GTIN_REASON: 'Motivo de GTIN vacío', VEHICLE_TYPE: 'Tipo de vehículo', SELLER_SKU: 'SKU', COLOR: 'Color',
};

// El tercer valor indica que conviene nombrar los datos que MeLi señaló.
const REASONS: [RegExp, string, true?][] = [
  [/missing_(?:conditional_|catalog_)?required|required_fields/, 'Faltan datos obligatorios', true],
  [/deleted_required/, 'No se puede borrar un dato obligatorio', true],
  [/product_identifier|gtin/, 'El código de barras no es válido o pertenece a otro producto'],
  [/number_invalid_format|attribute\.values\.name|invalid_length|sale_units/, 'Un dato tiene un formato o una longitud que MeLi no acepta', true],
  [/seller\.package/, 'Revisa las medidas y el peso del paquete'],
  [/pictures?\.(?:invalid_size|.*small)/, 'Cada foto necesita al menos 500 píxeles en uno de sus lados'],
  [/pictures?\.max/, 'Supera la cantidad de fotos que admite la categoría'],
  [/pictures?|requiresPictures/, 'MeLi no pudo usar una de las fotos'],
  [/title\.minimum_length/, 'El nombre necesita más detalles del producto'],
  [/description/, 'La descripción tiene símbolos o un formato que MeLi no acepta'],
  [/price/, 'El precio está fuera de lo que permite la categoría o lo controla MeLi'],
  [/not_authorized/, 'MeLi pide acreditar la marca para vender en esta categoría'],
  [/category_id/, 'La categoría no admite esta publicación'],
];
// Motivos que MeLi da en el texto. Dicen más que el código, que solo señala el dato.
const TEXTS: [RegExp, string][] = [
  [/has_bids|has (?:bids|sales)|sold_quantity|with sales/i, 'La publicación ya tiene ventas y MeLi no permite cambiar este dato'],
  [/optimistic lock/i, 'MeLi todavía procesa otro cambio. Espera un minuto y vuelve a intentar'],
  [/below the minimum allowed size/i, 'Cada foto necesita al menos 500 píxeles en uno de sus lados'],
  [/status:\s*closed/i, 'La publicación está finalizada'],
];

const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const clip = (text: string) => text.length > 220 ? text.slice(0, 217).trimEnd() + '…' : text;

function explainCause(cause: Cause, names: Names) {
  const text = typeof cause.message === 'string' ? cause.message.trim() : '';
  const told = TEXTS.find(([pattern]) => pattern.test(text)), found = REASONS.find(([pattern]) => pattern.test(String(cause.code ?? '')));
  if (told || !found) return told?.[1] ?? clip(text);
  const ids = found[2] ? text.match(/\[([A-Z][A-Z0-9_]*(?:\s*,\s*[A-Z][A-Z0-9_]*)*)\]/)?.[1].split(/\s*,\s*/) : undefined;
  return found[1] + (ids ? ': ' + ids.map(id => names[id] ?? NAMES[id] ?? id).join(', ') : '');
}

/** Los avisos que MeLi agrega a la misma lista solo se usan si no hay errores. */
function causesOf(body: Record<string, unknown>) {
  const causes = (Array.isArray(body.cause) ? body.cause : [body.cause]).filter(record) as Cause[];
  const blocking = causes.filter(cause => cause.type !== 'warning');
  return blocking.length ? blocking : causes;
}

/** El rechazo señala un dato de la ficha: se corrige y se vuelve a enviar. */
export const isAboutData = ({ body }: MeliApiError) => record(body)
  && causesOf(body).some(cause => /attribute|missing_|required_fields|identifier|gtin/.test(String(cause.code ?? '')));

/** Motivos de un rechazo. */
export function meliReasons(body: unknown, names: Names = {}): string[] {
  if (!record(body)) return [];
  const reasons = causesOf(body).map(cause => explainCause(cause, names));
  if (!reasons.some(Boolean)) {
    const text = [body.message, body.error].filter(v => typeof v === 'string').join(' · ');
    reasons.push(TEXTS.find(([pattern]) => pattern.test(text))?.[1] ?? clip(text));
  }
  return [...new Set(reasons.filter(Boolean))];
}

/** Texto en español para mostrar en pantalla. No expone respuestas crudas ni detalles de la base de datos. */
export function explainError(error: unknown, names?: Names): string {
  if (error instanceof MeliApiError) {
    if (error.status === 401 || error.status === 403) return 'MeLi no autorizó la operación. Revisa la conexión y los permisos de la cuenta.';
    if (error.status === 404) return 'MeLi no encontró este registro en la cuenta conectada.';
    if (error.status === 429) return 'MeLi limitó las consultas. Espera un minuto y vuelve a intentar.';
    if (error.status >= 500) return 'MeLi no está disponible en este momento. Comprueba el resultado antes de repetir.';
    return meliReasons(error.body, names).join(' · ') || 'MeLi rechazó la operación. Revisa el contenido y el estado de la publicación.';
  }
  if (!(error instanceof Error)) return 'No se pudo completar la operación.';
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return 'MeLi tardó en responder. Comprueba el resultado antes de repetir.';
  if (error.message === 'fetch failed') return 'No hubo conexión con MeLi. Vuelve a intentar.';
  if ('code' in error || /prisma/i.test(error.message)) return 'No se pudieron leer o guardar los datos de la tienda.';
  return clip(error.message);
}
