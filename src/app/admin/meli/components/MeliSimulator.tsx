'use client';

import { useState } from 'react';
import { Alert, Button, InputNumber, Select, Slider } from 'antd';
import { discountPrice, estimateDiscountShipping, simulate, type SaleQuote } from '@/lib/meli/analytics';
import { quoteListing, priceBasis } from '@/lib/meli/priceModel';
import { formatCurrency as money } from '@/utils/formatCurrency';
import { percent } from './MeliPerformance';
import type { ListingRow, MeliConfig } from '../types';

export default function MeliSimulator({ product, config, cost, target }: {
  product: ListingRow; config: MeliConfig; cost: number | null; target: number;
}) {
  const live = product.live?.livePrice ?? product.meliPrice;
  const [origin, choose] = useState(live > 0 ? 'live' : 'suggestion');
  const [suggestion, suggest] = useState<SaleQuote>();
  const [verified, verify] = useState<SaleQuote>();
  const [discount, setDiscount] = useState(0);
  const [busy, setBusy] = useState('');
  const [error, fail] = useState('');
  if (config.fixedCostMode !== 'shipping' && config.fixedCostMode !== 'operating') {
    return <p>Falta decir en Ajustes qué cubre el costo fijo para hacer cuentas.</p>;
  }
  const reference = quoteListing(priceBasis(product.basePrice,cost),config,product.listingType);
  const useSuggestion = origin === 'suggestion' || !(live > 0);
  const saved = cost === (product.cost ?? null);
  const suggested = saved ? suggestion : undefined;
  const price = useSuggestion ? suggested?.meliPrice ?? reference.meliPrice : live;
  if (!Number.isFinite(price) || price < 1) return <p>Este repuesto no tiene precio en la tienda.</p>;
  const final = discountPrice(price,discount);
  const provision = config.fixedCostMode === 'shipping' ? config.fixedCostCOP : 0;
  const cached = verified?.meliPrice === final ? verified :
    suggested?.meliPrice === final ? suggested : product.quote?.meliPrice === final ? product.quote : undefined;
  const threshold = config.freeShippingThresholdCOP ?? 60000;
  const crossesThreshold = price >= threshold && final < threshold;
  const quote: SaleQuote = cached ?? {
    meliPrice:final, fee:Math.round(final*reference.meliCommissionRate/100),
    shipping:estimateDiscountShipping(price, final, provision, config.meliShippingCostCOP ?? 10000, threshold),
    operating:reference.fixedCostCOP, freightSource:'estimado',
  };
  const result = simulate(quote,cost,target);
  async function request(kind: 'suggestion'|'final') {
    setBusy(kind);
    fail('');
    try {
      const response = await fetch('/api/admin/meli/control', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action:'quote',id:product.productId,scenarioPrice:kind === 'final' ? final : undefined}),
      });
      const data = await response.json();
      if (!response.ok || !data.quote) throw new Error(data.error);
      if (kind === 'suggestion') {
        suggest(data.quote);
        verify(undefined);
        choose('suggestion');
        setDiscount(0);
      } else verify(data.quote);
    } catch (e) { fail((e as Error).message || 'Mercado Libre no respondió. Intenta otra vez.'); }
    finally { setBusy(''); }
  }
  const change = (value: number) => {setDiscount(Math.min(99,Math.max(0,value)));fail('');};
  return <div className="mc-simulator">
    <label>Calcular desde<Select value={useSuggestion?'suggestion':'live'} disabled={!!busy}
      onChange={v=>{choose(v);change(0);}} options={[
        ...(live>0?[{value:'live',label:`El precio de hoy allá, ${money(live)}`}]:[]),
        {value:'suggestion',label:`El precio sugerido, ${suggested?'':'cerca de '}${money(suggested?.meliPrice ?? reference.meliPrice)}`},
      ]} /></label>
    <div className="mc-heading"><b>Descuento</b>
      <InputNumber aria-label="Descuento en porcentaje" value={discount} min={0} max={99} precision={1}
        suffix="%" disabled={!!busy} onChange={v=>change(v??0)}/></div>
    <Slider aria-label="Descuento" min={0} max={99} value={discount} step={0.5} onChange={change} disabled={!!busy}/>
    <div className="mc-simulation" aria-live="polite">
      <div><small>Se vende en</small><strong>{money(final)}</strong></div>
      <div><small>{result.contribution != null && result.contribution < 0 ? 'Pierdes' : 'Ganas'}</small><strong className={result.contribution != null && result.contribution < 0?'mc-negative':''}>
        {result.contribution == null?'Falta el costo':money(Math.abs(result.contribution))}</strong></div>
      <div><small>De lo vendido</small><strong>{percent(result.margin)}</strong></div>
    </div>
    <p className="mc-readings">
      <span>{cached ? 'Comisión' : 'Comisión, cerca de'} <b>{money(quote.fee)}</b></span>
      <span>{quote.freightSource === 'estimado' ? 'Envío, cerca de' : 'Envío'} <b>{money(quote.shipping)}</b></span>
      <span>Preparación <b>{money(quote.operating)}</b></span>
      <span>Te cuesta <b>{cost ? money(cost) : 'sin escribir'}</b></span>
    </p>
    {!cached && crossesThreshold && <p>Con el descuento, el precio baja del monto con envío gratis obligatorio. Dejamos contado el envío para no calcular de más lo que ganas. Confírmalo con «Consultar los cobros».</p>}
    {result.minimum != null && <p><b className={final < result.minimum ? 'mc-negative':'mc-positive'}>
      {result.contribution! < 0 ? 'Venderías perdiendo.' : final < result.minimum ? 'Ganas menos de lo que esperas.' : 'Ganas lo que esperas o más.'}</b>
      {` Para ganar el ${percent(target)}, véndelo al menos en ${money(result.minimum)}.`}</p>}
    {!saved && <p>La cuenta usa el costo que escribiste. Guárdalo para pedir un precio sugerido.</p>}
    {product.meliItemId && <div className="mc-actions">
      <Button loading={busy==='final'} disabled={!!busy} onClick={()=>request('final')}>Consultar los cobros</Button>
      <Button loading={busy==='suggestion'} disabled={!!busy || !saved} onClick={()=>request('suggestion')}>Pedir un precio sugerido</Button>
    </div>}
    {error && <Alert type="error" message={error} showIcon/>}
    <small>La cuenta es por unidad. Consultar no cambia tu publicación.</small>
  </div>;
}
