import test from 'node:test';
import assert from 'node:assert/strict';
import { ordersWorkbook, packingSlips } from '../src/lib/panel/orderFiles';
import type { PanelOrder } from '../src/lib/panel/orders';

const order = (more: Partial<PanelOrder> = {}): PanelOrder => ({
  id: 12, reference: 'AR-100-ABCD', createdAt: '2026-12-01T04:30:00Z', status: 'SHIPPED', paymentMethod: 'WOMPI', total: 109_000, shipping: 10_000, unreserved: false,
  customer: { name: 'José Peña', email: null, phone: '3101234567', document: '1036' }, delivery: { address: 'Calle 1 # 2-3', city: 'Rionegro', department: 'Antioquia', postalCode: null }, note: null,
  tracking: { number: '9988', url: null }, transaction: null, seller: 'Juan', coupon: 'JUAN10', unsent: false,
  lines: [{ key: 'p1', kind: 'product', id: 'filtro', name: 'Filtro de aceite', imageUrl: null, units: 2, price: 30_000 }, { key: 'c1', kind: 'combo', id: 'kit', name: 'Combo freno', imageUrl: null, units: 1, price: 50_000 }],
  ...more,
});

test('el Excel trae cada pedido con lo que de verdad se pagó, también los enviados y los combos', async () => {
  const book = await ordersWorkbook([order(), order({ id: 13, status: 'CANCELLED', total: 5_000, delivery: null, coupon: null })]);
  const [orders, lines] = book.worksheets;
  const read = (sheet: typeof orders, row: number) => {
    const names = (sheet.getRow(1).values as string[]).slice(1), values = (sheet.getRow(row).values as unknown[]).slice(1);
    return Object.fromEntries(names.map((name, index) => [name, values[index]]));
  };
  assert.deepEqual(read(orders, 2), {
    'Pedido': 12, 'Fecha': new Date('2026-11-30T23:30:00Z'), 'Estado': 'Enviado', 'Pago': 'Wompi', 'Cliente': 'José Peña', 'Celular': '3101234567', 'Correo': undefined, 'Cédula': '1036', 'Dirección': 'Calle 1 # 2-3', 'Ciudad': 'Rionegro',
    'Departamento': 'Antioquia', 'Repuestos': 110_000, 'Descuento': 11_000, 'Envío': 10_000, 'Total': 109_000, 'Guía': '9988', 'Vendedor': 'Juan', 'Código': 'JUAN10', 'Referencia': 'AR-100-ABCD',
  });
  assert.deepEqual([read(orders, 3).Estado, read(orders, 3).Ciudad], ['Cancelado', undefined]);
  assert.deepEqual(read(lines, 3), { 'Pedido': 12, 'Fecha': new Date('2026-11-30T23:30:00Z'), 'Cliente': 'José Peña', 'Repuesto': 'Combo freno', 'Unidades': 1, 'Precio pagado': 50_000, 'Subtotal': 50_000 });
  assert.equal(lines.rowCount, 5);
});

test('la hoja para empacar dice a quién va, qué lleva y si hay que cobrar', async () => {
  const written = (doc: Awaited<ReturnType<typeof packingSlips>>) => Buffer.from(doc.output('arraybuffer')).toString('latin1');
  const doc = await packingSlips([order({ status: 'PENDING', paymentMethod: 'CONTRAENTREGA' }), order({ status: 'APPROVED' })]);
  assert.equal(doc.getNumberOfPages(), 2);
  const text = written(doc);
  for (const needed of ['José Peña', '3101234567', 'Calle 1 # 2-3', 'Rionegro, Antioquia', 'Filtro de aceite', 'Combo freno']) assert.ok(text.includes(needed), needed);
  assert.equal(text.split('Cobrar al entregar').length - 1, 1, 'solo el de contra entrega');
  assert.match(text, /Cobrar al entregar: \$ 109\.000/);
});
