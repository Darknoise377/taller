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
    return <p>Clasifica el costo fijo en Ajustes para simular.</p>;
  }
  const reference = quoteListing(priceBasis(product.basePrice,cost),config,product.listingType);
  const useSuggestion = origin === 'suggestion' || !(live > 0);
  const saved = cost === (product.cost ?? null);
  const suggested = saved ? suggestion : undefined;
  const price = useSuggestion ? suggested?.meliPrice ?? reference.meliPrice : live;
  if (!Number.isFinite(price) || price < 1) return <p>Falta el precio de referencia.</p>;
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
      if (!response.ok || !data.quote) throw new Error(data.error || 'No fue posible cotizar.');
      if (kind === 'suggestion') {
        suggest(data.quote);
        verify(undefined);
        choose('suggestion');
        setDiscount(0);
      } else verify(data.quote);
    } catch (e) { fail(e instanceof Error ? e.message : 'No fue posible cotizar.'); }
    finally { setBusy(''); }
  }
  const change = (value: number) => {setDiscount(Math.min(99,Math.max(0,value)));fail('');};
  return <div className="mc-simulator">
    <label>Precio de partida<Select value={useSuggestion?'suggestion':'live'} disabled={!!busy}
      onChange={v=>{choose(v);change(0);}} options={[
        ...(live>0?[{value:'live',label:(product.live?.livePrice?'En vivo':'Registrado')+' · '+money(live)}]:[]),
        {value:'suggestion',label:(suggested?'Cotizado':'Sugerido local')+' · '+money(suggested?.meliPrice ?? reference.meliPrice)},
      ]} /></label>
    <div className="mc-heading"><b>Descuento</b>
      <InputNumber aria-label="Descuento porcentual" value={discount} min={0} max={99} precision={1}
        suffix="%" disabled={!!busy} onChange={v=>change(v??0)}/></div>
    <Slider aria-label="Descuento" min={0} max={99} value={discount} step={0.5} onChange={change} disabled={!!busy}/>
    <div className="mc-simulation" aria-live="polite">
      <div><small>Venta final</small><strong>{money(final)}</strong></div>
      <div><small>Contribución</small><strong className={result.contribution != null && result.contribution < 0?'mc-negative':''}>
        {result.contribution == null?'Falta costo':money(result.contribution)}</strong></div>
      <div><small>Margen</small><strong>{percent(result.margin)}</strong></div>
    </div>
    <p>{cached ? cached === product.quote ? 'Cotización guardada' : 'Comisión cotizada' : 'Comisión estimada'} {money(quote.fee)} · Flete {quote.freightSource} {money(quote.shipping)} · Preparación {money(quote.operating)} · Compra {cost ? money(cost) : 'pendiente'}</p>
    {!cached && crossesThreshold && <p>El precio con descuento baja del umbral. Mantuvimos la previsión de envío para evitar sobreestimar el margen. Comprueba el flete al cotizar.</p>}
    {result.minimum != null && <p><b className={final < result.minimum ? 'mc-negative':'mc-positive'}>
      {result.contribution! < 0 ? 'Venta con pérdida' : final < result.minimum ? 'Por debajo del objetivo' : 'Cumple el objetivo'}</b>
      {' · Mínimo para ' + percent(target) + ' con estos cargos ' + money(result.minimum)}. Las tarifas pueden variar al cambiar el precio.</p>}
    {!saved && <p>El cálculo usa el costo escrito sin guardar. Guarda el costo para pedir un precio sugerido.</p>}
    {product.meliItemId && <div className="mc-actions">
      <Button loading={busy==='final'} disabled={!!busy} onClick={()=>request('final')}>Cotizar precio final</Button>
      <Button loading={busy==='suggestion'} disabled={!!busy || !saved} onClick={()=>request('suggestion')}>Pedir precio sugerido</Button>
    </div>}
    {error && <Alert type="error" message={error} showIcon/>}
    <small>Simulación por unidad. Cotizar consulta MeLi y deja la publicación intacta.</small>
  </div>;
}
