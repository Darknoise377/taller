/**
 * Thin wrapper around the Mercado Libre REST API.
 * Every method automatically injects a valid Bearer token
 * (refreshing it when necessary via getValidToken).
 */
import { getValidToken } from './auth';
import { MeliApiError } from './errors';

export { MeliApiError } from './errors';

const BASE = 'https://api.mercadolibre.com';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

const TEMPORARY = new Set([429, 500, 502, 503, 504]);

async function meliRequest<T>(
  method: HttpMethod,
  path: string,
  body?: unknown,
  apiVersion?: '1' | '2',
): Promise<T> {
  const token = await getValidToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    Accept: 'application/json',
  };
  if (apiVersion) headers['Api-Version'] = apiVersion;
  if (body) headers['Content-Type'] = 'application/json';

  const send = () => fetch(`${BASE}${path}`, {
    method,
    signal: AbortSignal.timeout(12000),
    cache: "no-store",
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
  let res = await send();
  // Only reads are repeated: a failed write can have been applied.
  if (method === 'GET' && TEMPORARY.has(res.status)) {
    const seconds = Number(res.headers.get('retry-after'));
    await new Promise(resolve => setTimeout(resolve, seconds > 0 ? Math.min(seconds * 1000, 3000) : 700));
    res = await send();
  }

  if (!res.ok) {
    const text = await res.text();
    let detail: unknown;
    try { detail = JSON.parse(text); } catch { /* Mercado Libre also answers with plain text */ }
    throw new MeliApiError(res.status, `Mercado Libre API ${method} ${path} → ${res.status}: ${text}`, detail);
  }

  return res.status === 204 ? undefined as T : await res.json() as T;
}

// ─── User ─────────────────────────────────────────────────────────────────────
export interface MeliUser {
  id: number;
  nickname: string;
  email: string;
  site_id: string;
}

export interface ChannelQuestion {
  id: number; seller_id: number; item_id: string; status: string; text: string; date_created: string;
  answer?: { text: string; date_created?: string } | null;
}
export interface Reputation {
  level_id?: string | null; power_seller_status?: string | null;
  transactions?: { total?: number; completed?: number; canceled?: number; period?: string };
  metrics?: Record<string, { period?: string; rate?: number; value?: number; excluded?: { real_rate?: number } }>;
}
export interface Compatibility {
  catalog_product_id?: string | null; catalog_product_name?: string; note?: string; total?: number; domain_id?: string | null;
  restrictions?: { attribute_id?: string; attribute_values?: { values?: { value_name?: string }[] }[] }[];
}
export interface Campaign {
  id: number; name: string; status: string; currency_id?: string; daily_budget?: number;
  metrics?: { clicks?: number; prints?: number; cost?: number; total_amount?: number };
}
/** Puntaje de calidad que MeLi calcula para una publicación (0 a 100) y sus tareas pendientes. */
export interface Performance {
  entity_id: string; score?: number; level?: string; level_wording?: string; calculated_at?: string;
  buckets?: { key: string; status?: string; score?: number; title?: string;
    variables?: { key: string; status?: string; score?: number; title?: string;
      rules?: { key: string; status?: string; progress?: number; mode?: string;
        wordings?: { title?: string; label?: string; link?: string } }[] }[] }[];
}
export interface Promotion {
  id: string; name?: string; type: string; status: string; finish_date?: string; deadline_date?: string;
  benefits?: { meli_percent?: number; seller_percent?: number };
}

export const meliApi = {
  questions: (seller: string, status: 'UNANSWERED' | 'ANSWERED', offset: number) =>
    meliRequest<{ total: number; questions: ChannelQuestion[] }>('GET', '/questions/search?' +
      new URLSearchParams({ seller_id:seller, api_version:'4', status, offset:String(offset), limit:'10',
        sort_fields:'date_created', sort_types:status === 'UNANSWERED' ? 'ASC' : 'DESC' })),
  question: (id: string) => meliRequest<ChannelQuestion>('GET', '/questions/' + id + '?api_version=4'),
  answer: (id: number, text: string) => meliRequest<unknown>('POST','/answers',{question_id:id,text}),
  reputation: (seller: string) => meliRequest<{id:number; seller_reputation?: Reputation}>('GET','/users/' + seller),
  fit: (item: string) => meliRequest<{ products?: Compatibility[]; universal?: unknown[] }>(
    'GET','/items/' + item + '/compatibilities?extended=true'),
  acceptFit: (item: string) => meliRequest<{ created_compatibilities_count?: number; failed_compatibilities?: unknown[] }>('POST','/items/' + item + '/compatibilities/suggestions/accept'),
  advertisers: () => meliRequest<{ advertisers: {advertiser_id:number; site_id:string; advertiser_name?:string}[] }>(
    'GET', '/advertising/advertisers?product_id=PADS',undefined,'1'),
  campaigns: (advertiser: number, from: string, to: string, offset: number) =>
    meliRequest<{ results: Campaign[]; paging?: {total:number} }>('GET',
      '/advertising/MCO/advertisers/' + advertiser + '/product_ads/campaigns/search?' +
      new URLSearchParams({date_from:from,date_to:to,limit:'10',offset:String(offset),metrics:'clicks,prints,cost,total_amount'}),undefined,'2'),
  promotions: (seller: string, offset: number) => meliRequest<{ results: Promotion[]; paging?: {total:number} }>(
    'GET','/seller-promotions/users/' + seller + '?app_version=v2&limit=10&offset=' + offset),
  // ─── Items ─────────────────────────────────────────────────────────────────
  createItem: (payload: MeliItemPayload) =>
    meliRequest<MeliItemResponse>('POST', '/items', payload),

  updateItem: (itemId: string, payload: Partial<MeliItemPayload>) =>
    meliRequest<MeliItemResponse>('PUT', `/items/${itemId}`, payload),

  salePrice: (itemId:string) => meliRequest<{
    amount:number; regular_amount?:number | null; currency_id:string; metadata?:{ promotion_id?:string; promotion_type?:string };
  }>('GET','/items/'+itemId+'/sale_price?context=channel_marketplace'),

  /** `internal` also returns hidden attributes, which must be sent again when attributes change. */
  getItem: (itemId: string, internal = false) =>
    meliRequest<MeliItemDetail>('GET', `/items/${itemId}${internal ? '?include_internal_attributes=true' : ''}`),

  getItemDescription: (itemId: string) =>
    meliRequest<{ plain_text?: string; text?: string }>('GET', `/items/${itemId}/description`),

  /** Only for listings without a description: MeLi rejects a second one. */
  createItemDescription: (itemId: string, description: { plain_text: string }) =>
    meliRequest<unknown>('POST', `/items/${itemId}/description`, description),

  updateItemDescription: (itemId: string, description: { plain_text: string }) =>
    meliRequest<unknown>('PUT', `/items/${itemId}/description?api_version=2`, description),

  getPerformance: (itemId: string) =>
    meliRequest<Performance>('GET', `/item/${itemId}/performance`),

  itemQuestions: (itemId: string) =>
    meliRequest<{ total: number; questions: ChannelQuestion[] }>('GET', '/questions/search?' +
      new URLSearchParams({ item: itemId, api_version: '4', limit: '10', sort_fields: 'date_created', sort_types: 'DESC' })),

  /** Total visits per item in a date range (multi-get, up to ~50 ids) */
  getItemsVisits: (itemIds: string[], dateFrom: string, dateTo: string) => {
    const ids = itemIds.join(',');
    return meliRequest<MeliVisitsEntry[]>(
      'GET',
      `/items/visits?ids=${ids}&date_from=${dateFrom}&date_to=${dateTo}`,
    );
  },

  /** Up to 20 IDs per request (MeLi limit) */
  getItemsByIds: (itemIds: string[]) => {
    const ids = itemIds.join(',');
    const attrs =
      'id,title,status,sub_status,tags,permalink,price,available_quantity,category_id';
    return meliRequest<MeliMultigetEntry[]>(
      'GET',
      `/items?ids=${ids}&attributes=${attrs}`,
    );
  },

  /** Publicaciones de la cuenta, de a 50. Por esta vía MeLi entrega hasta mil. */
  accountItems: (seller: string, offset: number) =>
    meliRequest<{ results: string[]; paging?: { total?: number } }>('GET', `/users/${seller}/items/search?limit=50&offset=${offset}`),

  /** Hasta 20 publicaciones con los datos que compara la corrección en conjunto. */
  compareItems: (itemIds: string[]) =>
    meliRequest<MeliMultigetEntry[]>('GET', `/items?ids=${itemIds.join(',')}&include_internal_attributes=true&attributes=` +
      'id,seller_id,title,family_name,status,sub_status,tags,permalink,price,available_quantity,category_id,sold_quantity,shipping,attributes'),

  /** Motivo de la última moderación vigente. Responde 404 si no tiene ninguna. */
  lastModeration: (itemId: string) =>
    meliRequest<unknown>('GET', `/moderations/last_moderation/${itemId}-ITM`),

  pauseItem: (itemId: string) =>
    meliRequest<MeliItemResponse>('PUT', `/items/${itemId}`, { status: 'paused' }),

  resumeItem: (itemId: string) =>
    meliRequest<MeliItemResponse>('PUT', `/items/${itemId}`, { status: 'active' }),

  closeItem: (itemId: string) =>
    meliRequest<MeliItemResponse>('PUT', `/items/${itemId}`, { status: 'closed' }),

  // ─── Orders ────────────────────────────────────────────────────────────────
  getOrder: (orderId: string) =>
    meliRequest<MeliOrderResponse>('GET', `/orders/${orderId}`),

  getPack: (packId: string) =>
    meliRequest<{ orders: { id: number }[] }>('GET', `/packs/${encodeURIComponent(packId)}`),

  searchOrders: (sellerId: number, limit = 50, offset = 0, from?: string, to?: string) => {
    const params = new URLSearchParams({ seller: String(sellerId), sort: 'date_desc', limit: String(limit), offset: String(offset) });
    if (from) params.set('order.date_last_updated.from', from);
    if (to) params.set('order.date_last_updated.to', to);
    return meliRequest<{ results: MeliOrderResponse[]; paging: { total: number } }>('GET', '/orders/search?' + params);
  },

  fees: (params: URLSearchParams) =>
    meliRequest<FeeQuote | FeeQuote[]>('GET', '/sites/MCO/listing_prices?' + params),

  shippingQuote: (seller: string, params: URLSearchParams) =>
    meliRequest<{ coverage?: { all_country?: { list_cost?: number; currency_id?: string } } }>(
      'GET', '/users/' + seller + '/shipping_options/free?' + params),

  // ─── Shipments ─────────────────────────────────────────────────────────────
   getShipment: (shipmentId: string) =>
    meliRequest<MeliShipmentResponse>('GET', `/shipments/${shipmentId}`),

  getShipmentCosts: (shipmentId: string) =>
    meliRequest<MeliShipmentCostsResponse>('GET', `/shipments/${shipmentId}/costs`),

  getShipmentSla: (shipmentId:string) =>
    meliRequest<{expected_date?:string;status?:string}>('GET', `/shipments/${shipmentId}/sla`),

  getShippingPDF: async (ids:string[]) => {
    if (!ids.length || ids.some(id=>!/^\d+$/.test(id))) throw Error('Ese envío no existe en Mercado Libre.');
    const token=await getValidToken();
    const res=await fetch(BASE+'/shipment_labels?shipment_ids='+ids.join(',')+'&response_type=pdf',{
      headers:{Authorization:'Bearer '+token,Accept:'application/pdf'},
      signal:AbortSignal.timeout(15000),cache:'no-store',redirect:'error',
    });
    if (!res.ok) throw new MeliApiError(res.status,'Mercado Libre no entregó la etiqueta');
    const pdf=await res.arrayBuffer();
    if (!validLabelPDF(pdf)) throw new MeliApiError(502,'Mercado Libre no entregó la etiqueta en PDF');
    return pdf;
  },

  // ─── Categories ────────────────────────────────────────────────────────────
  predictCategory: (title: string, siteId = 'MCO') =>
    meliRequest<MeliCategoryPrediction[]>(
      'GET',
      `/sites/${siteId}/domain_discovery/search?q=${encodeURIComponent(title)}`,
    ),

  getCategoryAttributes: (categoryId: string) =>
    meliRequest<MeliCategoryAttribute[]>('GET', `/categories/${categoryId}/attributes`),

  getCategory: (categoryId: string) =>
    meliRequest<MeliCategoryDetail>('GET', `/categories/${categoryId}`),

  // ─── Account ───────────────────────────────────────────────────────────────
  getMe: () => meliRequest<MeliUser>('GET', '/users/me'),
};

// ─── Payload / Response types ─────────────────────────────────────────────────

export interface MeliValue { id: string; value_id?: string | null; value_name: string | null }
export interface MeliPicture { id: string; url?: string; secure_url?: string; size?: string; max_size?: string }

export interface MeliItemPayload {
  // Cuenta migrada al modelo User Products: MeLi rechaza "title" y usa "family_name" en su lugar
  title?: string;
  family_name?: string;
  category_id: string;
  price: number;
  currency_id: string;          // 'COP'
  available_quantity: number;
  buying_mode: string;          // 'buy_it_now'
  condition: string;            // 'new'
  listing_type_id: string;      // 'gold_special' | 'gold_pro'
  description?: { plain_text: string };
  pictures?: ({ source: string } | { id: string })[];
  attributes?: MeliValue[];
  sale_terms?: MeliValue[];
  shipping?: {
    mode: string;
    local_pick_up: boolean;
    free_shipping: boolean;
  };
}

export interface MeliItemResponse {
  id: string;
  title: string;
  price: number;
  original_price?: number | null;
  available_quantity: number;
  status: string;
  permalink: string;
}

/** Full item payload from GET /items/{id} or multiget body */
export interface FeeQuote {
  listing_type_id: string;
  currency_id?: string;
  sale_fee_amount: number;
  sale_fee_details?: { fixed_fee?: number; percentage_fee?: number };
}

export interface MeliItemDetail {
  currency_id?: string;
  variations?: unknown[];
  original_price?: number | null;
  deal_ids?: string[];
  seller_id?: number;
  catalog_product_id?: string | null;
  attributes?: (MeliValue & { name?: string; values?: { id?: string | null; name?: string | null }[] })[];
  sale_terms?: MeliValue[];
  pictures?: MeliPicture[];
  family_name?: string | null;
  user_product_id?: string | null;
  catalog_listing?: boolean;
  sold_quantity?: number;
  listing_type_id?: string;
  shipping?: { mode?: string; logistic_type?: string; free_shipping?: boolean };

  id: string;
  title: string;
  price: number;
  available_quantity: number;
  status: string;
  sub_status?: string[];
  tags?: string[];
  permalink?: string;
  category_id?: string;
}

type MeliMultigetEntry = {
  code: number;
  body: MeliItemDetail | null;
};

export type MeliVisitsEntry = {
  item_id: string;
  total_visits?: number;
};

export interface MeliOrderResponse {
  last_updated?: string;
  date_last_updated?: string;
  pack_id?: number | null;
  seller?: { id: number };
  id: number;
  status: string;
  date_created: string;
  buyer: { id: number; nickname: string; email: string };
  order_items: Array<{
    item: { id: string; title: string; variation_id?: number | null };
    quantity: number;
    unit_price: number;
    sale_fee?: number;          // Real MeLi commission for this line (per unit, same basis as unit_price)
    listing_type_id?: string;   // Real listing type this item was sold under
    gross_price?: number;       // Real gross total before discounts, for this line
  }>;
  total_amount: number;
  currency_id: string;
  shipping?: { id: number; status: string };
  payments?: Array<{
    id: number;
    status: string;
    payment_method_id: string;
    transaction_amount_refunded?: number;
    marketplace_fee?: number;   // Real total MeLi commission charged for this payment
    shipping_cost?: number;
    transaction_amount?: number;
  }>;
  tags?: string[];
}

export function validLabelPDF(buffer:ArrayBuffer) {
  return buffer.byteLength>8 && new TextDecoder().decode(buffer.slice(0,5))==='%PDF-' &&
    new TextDecoder().decode(buffer.slice(-1024)).includes('%%EOF');
}

export interface MeliShipmentResponse {
  sender_id?: number|string;
  sender?: {id?:number|string};
  substatus?: string|null;
  mode?: string;
  logistic_type?: string;
  id: number;
  status: string;
  order_cost?: number;   // NOTE: equals the order's total_amount, NOT the shipping cost. Use /shipments/{id}/costs.senders[].cost instead.
  base_cost?: number;    // Base cost before seller discounts
  tracking_number?: string;
  receiver_address?: {
    city: { name: string };
    state: { name: string };
    street_name: string;
    street_number: string;
    zip_code: string;
    receiver_name: string;
    receiver_phone: string;
  };
}

export interface MeliShipmentCostsResponse {
  gross_amount?: number;
  currency_id?: string;
  base_exchange?: unknown;
  receiver?: {
    user_id?: number;
    cost?: number;
    compensation?: number;
    save?: number;
    cost_details?: unknown[];
    discounts?: unknown[];
  };
  senders?: Array<{
    user_id?: number;
    cost?: number;
    compensation?: number;
    save?: number;
    charges?: Record<string, number>;
    discounts?: unknown[];
  }>;
}

export interface MeliCategoryPrediction {
  domain_id: string;
  domain_name: string;
  category_id: string;
  category_name: string;
}

export interface MeliCategoryDetail {
  id: string;
  name: string;
  path_from_root: { id: string; name: string }[];
  children_categories?: { id: string; name: string }[];
  settings?: { max_title_length?: number; max_pictures_per_item?: number; listing_allowed?: boolean };
}

export interface MeliCategoryAttribute {
  id: string;
  name: string;
  value_type: string;   // 'string' | 'number' | 'list' | 'boolean' | ...
  tags: {
    required?: boolean;
    hidden?: boolean;
    read_only?: boolean;
    fixed?: boolean;
    inferred?: boolean;
    multivalued?: boolean;
    conditional_required?: boolean;
    catalog_required?: boolean;
    variation_attribute?: boolean;
  };
  hint?: string;
  tooltip?: string;
  value_max_length?: number;
  default_unit?: string;
  allowed_units?: { id: string; name: string }[];
  values?: { id: string; name: string }[];
}
