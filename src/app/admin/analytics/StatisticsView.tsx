'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { CHANNELS as PLACES, type TalkChannel } from '@/lib/panel/conversations';
import type { Asked } from '@/lib/panel/demand';
import { dayName, dayWords } from '@/lib/panel/period';
import { CHANNELS, type Channel, type Totals } from '@/lib/panel/sales';
import type { Statistics } from '@/lib/panel/statistics';
import { formatCurrency } from '@/utils/formatCurrency';
import { ChannelMark, plural, RankRows, SalesChart } from '../ui/charts';
import { Card, Empty, Figure, Figures, LINK, Rows } from '../ui/kit';

export const PARTS = [{ id: 'ventas', label: 'Ventas' }, { id: 'demanda', label: 'Demanda' }, { id: 'inventario', label: 'Inventario' }, { id: 'asistente', label: 'Asistente' }] as const;
export type Part = (typeof PARTS)[number]['id'];

const product = (id: string) => `/admin/products?edit=${id}`;
const sales = (count: number) => plural(count, 'venta', 'ventas');
const units = (count: number) => plural(count, 'unidad', 'unidades');
const left = (stock: number) => stock > 0 ? `${stock === 1 ? 'Queda' : 'Quedan'} ${stock}` : 'Agotado';
const Pair = ({ children }: { children: ReactNode }) => <div className="grid items-start gap-4 sm:gap-5 lg:grid-cols-2">{children}</div>;
/** Two columns that grow on their own. On a phone they are one list, in the `order` of each card. */
const Columns = ({ left, right }: { left: ReactNode; right: ReactNode }) => <Pair><div className="contents lg:grid lg:gap-5">{left}</div><div className="contents lg:grid lg:gap-5">{right}</div></Pair>;

function ChannelFigures({ channel, own }: { channel: Channel; own: Totals }) {
  const without = own.count - own.charged;
  return (
    <div className="border-t border-(--line) py-4 first:border-0 first:pt-0 last:pb-0">
      <p className="flex items-center gap-2 text-sm"><ChannelMark channel={channel} /><span className="font-semibold">{CHANNELS[channel]}</span> <span className="text-(--soft)">{sales(own.count)}</span></p>
      <dl className="mt-2 grid grid-cols-3 gap-3 text-sm">
        <div><dt className="text-(--soft)">Vendido</dt> <dd className="font-semibold">{formatCurrency(own.value)}</dd></div>
        {channel === 'meli' && own.charged > 0 && <>
          {' '}<div><dt className="text-(--soft)">Descontó</dt> <dd className="font-semibold">{formatCurrency(own.charges)}</dd></div>
          {' '}<div><dt className="text-(--soft)">Te quedó</dt> <dd className="font-semibold">{formatCurrency(own.chargedValue - own.charges)}</dd></div>
        </>}
      </dl>
      {channel === 'web' ? own.count > 0 && <p className="mt-2 text-sm text-(--soft)">Wompi cobra su comisión aparte y la tienda no la conoce.</p>
        : without > 0 && <p className="mt-2 text-sm text-(--soft)">Falta el descuento de {sales(without)}: Mercado Libre lo confirma después y no está en estas dos cifras.</p>}
    </div>
  );
}

function Sales({ period, sales: { now, before, web, meli, slices, pending, best, withoutCost } }: Statistics) {
  const by = period.days === 365 ? 'mes' : period.days === 90 ? 'semana' : 'día';
  return (
    <>
      <Card>
        <Figures>
          <Figure label="Vendiste" value={formatCurrency(now.value)}>{before.count ? `En ${period.before}: ${formatCurrency(before.value)} con ${sales(before.count)}` : `En ${period.before} no hubo ventas`}</Figure>
          <Figure label="Ventas" value={String(now.count)}>{units(now.units)}</Figure>
          <Figure label="Promedio por venta" value={now.count ? formatCurrency(Math.round(now.value / now.count)) : 'Sin ventas'}>Sin contar el envío</Figure>
          <Figure label="Esperan pago" value={formatCurrency(pending.value)}>{pending.count ? <Link href="/admin/orders?ver=cobrar" className={LINK}>Ver {plural(pending.count, 'pedido', 'pedidos')} de la página</Link> : 'Ningún pedido de la página'}</Figure>
        </Figures>
      </Card>
      <Card title={`Ventas por ${by}`}><SalesChart key={period.days} slices={slices} label={`Ventas por ${by}`} /></Card>
      <Pair>
        <Card title="Lo más vendido" text="Unidades de los dos canales.">
          {best.length ? (
            <RankRows rows={best.map((line) => ({
              key: line.kind + line.id, name: line.name, href: line.kind === 'product' ? product(line.id) : line.kind === 'combo' ? '/admin/combos' : undefined, value: units(line.units), size: line.units,
              note: `${formatCurrency(line.value)}${line.stock === undefined ? '' : `, ${left(line.stock).toLowerCase()}`}`,
            }))} />
          ) : <Empty title="No hubo ventas en este tiempo">Prueba con un período más largo.</Empty>}
        </Card>
        <div className="grid gap-4 sm:gap-5">
          <Card title="Por dónde vendiste"><ChannelFigures channel="meli" own={meli} /><ChannelFigures channel="web" own={web} /></Card>
          <Card title="Cuánto ganaste" text="Lo vendido, menos el costo del repuesto y lo que descuenta Mercado Libre. No resta la comisión de Wompi.">
            {now.profited > 0 ? <p className="text-2xl font-semibold tracking-tight">{formatCurrency(now.profit)} <span className="text-sm font-normal tracking-normal text-(--soft)">en {now.profited} de {sales(now.count)}</span></p>
              : <p className="text-sm">Aún no se puede saber cuánto ganaste: {now.count ? 'falta el costo de lo que vendiste.' : 'no hubo ventas en este tiempo.'}</p>}
            {withoutCost.length > 0 && (
              <div className="mt-4 border-t border-(--line) pt-4">
                <p className="mb-1 text-sm font-medium">Vendidos sin costo de compra. Escríbelo para saber el resto:</p>
                <Rows rows={withoutCost.slice(0, 5).map(({ id, name, units: count }) => ({ key: id, href: product(id), title: name, side: units(count) }))} />
              </div>
            )}
          </Card>
        </div>
      </Pair>
    </>
  );
}

const STEPS = [['visits', 'Entraron a la tienda'], ['parts', 'Abrieron un repuesto o combo'], ['carts', 'Agregaron al carrito'], ['checkouts', 'Empezaron a pagar'], ['paid', 'Compraron']] as const;

function AskedRows({ asked: { count, rows }, similar }: { asked: { count: number; rows: Asked[] }; similar: string }) {
  return (
    <>
      <Rows rows={rows.map(({ query, times, id, name }) => ({ key: query, href: id && product(id), title: query, side: plural(times, 'vez', 'veces'), note: name && `${similar}${name}` }))} />
      {count > rows.length && <p className="mt-3 text-sm text-(--soft)">y {count - rows.length} más, con menos búsquedas.</p>}
    </>
  );
}

function Demand({ period, demand: { opened, searches, missing, soldOut, found, viewed, steps } }: Statistics) {
  return (
    <>
      <Card>
        <Figures>
          <Figure label="Veces que abrieron un repuesto" value={opened.now.toLocaleString('es-CO')}>En {period.before}: {opened.before.toLocaleString('es-CO')}</Figure>
          <Figure label="Búsquedas en la tienda" value={searches.now.toLocaleString('es-CO')}>En {period.before}: {searches.before.toLocaleString('es-CO')}</Figure>
          <Figure label="Búsquedas sin respuesta" value={missing.times.toLocaleString('es-CO')}>De {plural(searches.now, 'búsqueda', 'búsquedas')}, con el catálogo de hoy</Figure>
          <Figure label="Buscaron algo agotado" value={soldOut.times.toLocaleString('es-CO')}>{soldOut.count ? plural(soldOut.count, 'cosa distinta', 'cosas distintas') : 'De lo que buscaron, nada está agotado'}</Figure>
        </Figures>
      </Card>
      <Columns left={<>
        <Card title="No lo encontraron" className="order-1 lg:order-none" text="Si lo puedes conseguir, es un repuesto que ya te están pidiendo. Si ya lo tienes, ponle ese nombre.">
          {missing.count ? <AskedRows asked={missing} similar="Lo más parecido: " /> : <Empty title="Todo lo que buscaron está en la tienda" />}
        </Card>
        <Card title="Lo más visto" className="order-4 lg:order-none" text="Si muchos lo abren y nadie lo compra, revisa el precio, las fotos o las unidades.">
          {viewed.length ? <RankRows rows={viewed.map(({ id, name, views, sold, stock }) => ({ key: id, name, href: product(id), value: plural(views, 'vista', 'vistas'), size: views, note: `${sold ? plural(sold, 'vendido', 'vendidos') : 'Sin ventas'}, ${left(stock).toLowerCase()}` }))} />
            : <Empty title="Nadie abrió un repuesto en este tiempo" />}
        </Card>
      </>} right={<>
          <Card title="De la visita a la compra" className="order-3 lg:order-none" text={steps ? `Visitas a la tienda desde el ${dayName(steps.since)}.` : undefined}>
            {steps ? (
              <>
                <RankRows rows={STEPS.map(([step, name]) => ({ key: step, name, value: steps[step].toLocaleString('es-CO'), size: steps[step] }))} />
                <p className="mt-4 border-t border-(--line) pt-3 text-sm text-(--soft)">En {plural(steps.contacts, 'visita abrieron', 'visitas abrieron')} WhatsApp: esas ventas no aparecen aquí si las cobras por fuera de la página.</p>
              </>
            ) : <Empty title="Todavía no hay visitas contadas">Aparecen aquí a medida que entran personas a la tienda. No se guarda quién es cada una.</Empty>}
          </Card>
          {soldOut.count > 0 && <Card title="Lo tienes agotado" className="order-2 lg:order-none" text="Lo buscaron y no quedan unidades."><AskedRows asked={soldOut} similar="" /></Card>}
          {found.count > 0 && <Card title="Lo buscan y lo tienes" className="order-5 lg:order-none" text="Buenos para destacar en la portada o en redes."><AskedRows asked={found} similar="" /></Card>}
      </>} />
    </>
  );
}

function Stock({ stock: { value, buy, still } }: Statistics) {
  const more = (count: number, shown: number, text: string) => count > shown && <p className="mt-3 text-sm text-(--soft)">y {count - shown} más, {text}.</p>;
  return (
    <>
      <Card>
        <Figures>
          <Figure label="Vale a precio de venta" value={formatCurrency(value.atPrice)}>{units(value.units)} de {plural(value.parts, 'repuesto', 'repuestos')}</Figure>
          <Figure label="Lo que te costó" value={value.costed ? formatCurrency(value.atCost) : 'Sin costos'}>{value.withoutCost ? <>Solo {value.costed} con costo. <Link href="/admin/products?ver=sin-costo" className={LINK}>Escribir los {value.withoutCost} que faltan</Link></> : 'De todos los repuestos'}</Figure>
          <Figure label="Quieto hace 90 días" value={formatCurrency(still.money)}>A su costo, o a su precio cuando falta el costo</Figure>
          <Figure label="Agotados" value={String(value.soldOut)}>{value.soldOut ? <Link href="/admin/products?ver=agotados" className={LINK}>Ver los agotados</Link> : 'Todo tiene unidades'}</Figure>
        </Figures>
      </Card>
      <Pair>
        <Card title="Por comprar" text="Agotados que siguen buscando, y los que se venden más rápido de lo que alcanza lo que queda.">
          {buy.count ? <>
            <Rows rows={buy.rows.map(({ id, name, stock, sold, views }) => ({ key: id, href: product(id), title: name, side: left(stock), note: `${sold ? plural(sold, 'vendido', 'vendidos') : 'Sin ventas'}, ${plural(views, 'vista', 'vistas')}` }))} />
            {more(buy.count, buy.rows.length, 'con menos salida')}
          </> : <Empty title="No hay nada urgente por comprar" />}
        </Card>
        <Card title={still.count ? `${plural(still.count, 'repuesto', 'repuestos')} sin vender en 90 días` : 'Sin vender en 90 días'} text="Ponlos en oferta, súmalos a un combo o publícalos en Mercado Libre.">
          {still.count ? <>
            <RankRows rows={still.rows.map(({ id, name, stock, money, views }) => ({ key: id, name, href: product(id), value: formatCurrency(money), size: money, note: `${units(stock)}, ${plural(views, 'vista', 'vistas')}` }))} />
            {more(still.count, still.rows.length, 'con menos plata')}
          </> : <Empty title="Todo se ha movido" />}
        </Card>
      </Pair>
    </>
  );
}

function Assistant({ period, assistant: { now: count, before, channels, orders, latest }, now }: Statistics & { now: number }) {
  if (!count) return <Card><Empty title="Nadie le ha escrito al asistente en este tiempo">{before ? `En ${period.before} hubo ${plural(before, 'conversación', 'conversaciones')}.` : 'Contesta en la tienda, en WhatsApp y en Messenger.'}</Empty></Card>;
  return (
    <Pair>
      <Card title={plural(count, 'conversación', 'conversaciones')} text={`En ${period.before}: ${before}. ${orders ? `${plural(orders, 'terminó', 'terminaron')} en un pedido.` : 'Ninguna terminó en un pedido.'}`}>
        <RankRows rows={(Object.keys(PLACES) as TalkChannel[]).map((place) => ({ key: place, name: PLACES[place], value: String(channels[place]), size: channels[place] }))} />
      </Card>
      <Card title="Lo último que preguntaron" action={<Link href="/admin/chat-analytics" className={`text-sm ${LINK}`}>Leer las conversaciones</Link>}>
        <Rows rows={latest.map(({ id, channel, time, text }) => ({ key: String(id), href: `/admin/chat-analytics?chat=${id}`, title: text, note: `${PLACES[channel]}, ${dayWords(time, now)}` }))} />
      </Card>
    </Pair>
  );
}

export default function StatisticsView({ data, part, now }: { data: Statistics; part: Part; now: number }) {
  return (
    <div className="grid gap-4 sm:gap-5">
      {part === 'ventas' ? <Sales {...data} /> : part === 'demanda' ? <Demand {...data} /> : part === 'inventario' ? <Stock {...data} /> : <Assistant {...data} now={now} />}
    </div>
  );
}
