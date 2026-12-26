import test from 'node:test';
import assert from 'node:assert/strict';
import { attention, type OpenOrder } from '../src/lib/panel/attention';
import { dispatchRows, type DispatchOrder, type DispatchReading } from '../src/lib/meli/dispatch';

const now = Date.parse('2026-12-25T15:00:00Z'), hour = 3_600_000;
const order = (id: number, more: Partial<OpenOrder> = {}): OpenOrder => ({ id, status: 'APPROVED', paymentMethod: 'WOMPI', customerName: 'Camila Rojas', createdAt: new Date(now - 5 * hour), stockRestoredAt: null, ...more });
const sale = (id: string, day = '2026-12-24T15:00:00Z', more: Partial<DispatchOrder> = {}): DispatchOrder => ({ id, shipmentId: `envio-${id}`, status: 'paid', stockState: 'counted', refunded: false, date: day, lines: [{ title: 'Kit de arrastre', itemId: 'MCO1', quantity: 1 }], ...more });
const reading = (more: Partial<DispatchReading> = {}): DispatchReading => ({ status: 'ready_to_ship', substatus: 'ready_to_print', tracking: null, logistic: 'drop_off', mode: 'me2', checkedAt: now, attempted: now, deadline: null, ...more });
const ask = (more: Partial<Parameters<typeof attention>[0]> = {}) => attention({ orders: [], shipments: [], stopped: 0, buy: [], offers: [], now, ...more });

test('sin nada pendiente no se inventa trabajo', () => {
  assert.deepEqual(ask(), []);
});

test('lo pagado se despacha y lo que espera el pago se cobra: son tareas distintas', () => {
  const tasks = ask({ orders: [order(1), order(2, { createdAt: new Date(now - 60 * hour) }), order(3, { status: 'PENDING' }), order(4, { status: 'PENDING', paymentMethod: 'CONTRAENTREGA' })] });
  assert.deepEqual(tasks.map(({ id, count, href }) => [id, count, href]), [['ship', 3, '/admin/orders?ver=despachar'], ['unpaid', 1, '/admin/orders?ver=cobrar']]);
  assert.equal(tasks[0].title, '3 pedidos de la página por despachar');
  assert.equal(tasks[0].urgent, true, 'uno lleva más de dos días pagado');
  assert.match(tasks[0].detail, /22 de diciembre/, 'el día de Bogotá, no el de Londres');
  assert.equal(tasks[1].title, '1 pedido sin pagar');
});

test('un pedido pagado sin unidades apartadas se avisa aparte y primero', () => {
  const [first] = ask({ orders: [order(1), order(2, { stockRestoredAt: new Date(now) })] });
  assert.equal(first.id, 'unreserved');
  assert.equal(first.urgent, true);
  assert.equal(first.title, '1 pedido pagado sin unidades apartadas');
});

test('Mercado Libre: lo atrasado va antes de lo que vence hoy, y lo que ya salió no aparece', () => {
  const orders = [sale('1'), sale('2'), sale('3'), sale('4')];
  const shipments = dispatchRows(orders, {
    'envio-1': reading({ deadline: now - hour }), 'envio-2': reading({ deadline: now + 3 * hour }), 'envio-3': reading({ deadline: now + 60 * hour }), 'envio-4': reading({ status: 'delivered' }),
  }, now);
  const tasks = ask({ shipments, orders: [order(1)] });
  assert.deepEqual(tasks.map(({ id, count, urgent }) => [id, count, urgent]), [['meli-late', 1, true], ['ship', 1, false], ['meli-ship', 2, false]]);
  assert.equal(tasks[0].title, '1 venta de Mercado Libre atrasada');
  assert.equal(tasks[2].detail, '1 se debe entregar hoy.');
  assert.equal(tasks[2].href, '/admin/meli?ver=despachos');
});

test('una venta vieja con un problema no se queda para siempre en la lista', () => {
  const orders = [sale('1', '2026-12-20T15:00:00Z', { stockState: 'unmapped' }), sale('2', '2026-08-20T15:00:00Z', { stockState: 'unmapped' })];
  const [task] = ask({ shipments: dispatchRows(orders, {}, now) });
  assert.deepEqual([task.id, task.count, task.detail], ['meli-check', 1, 'Una publicación no está unida a su repuesto.']);
});

test('reponer nombra lo primero que hay que comprar', () => {
  const [task] = ask({ buy: [{ name: 'BANDA FRENO TRASERO BOXER CT100' }, { name: 'FILTRO DE ACEITE' }, { name: 'KIT' }] });
  assert.deepEqual([task.id, task.count, task.title], ['buy', 3, '3 repuestos por reponer']);
  assert.equal(task.detail, 'Banda freno trasero Boxer CT100 y 2 más.');
  // With two names, the phone cut the end: how many more there are.
  const [long] = ask({ buy: [{ name: 'KIT DE ARRASTRE DOMINAR 400 UG / DUKE 250 390 NG 45T 15T CADENA 520 *120' }, { name: 'BOTELLA SUSPENSION DELANTERA IZQUIERDA PULSAR 180 UG4/ENDURANCE' }] });
  assert.equal(long.detail, 'Kit de arrastre Dominar 400 UG / Duke… y 1 más.');
  assert.equal(ask({ buy: [{ name: 'FILTRO DE ACEITE' }] })[0].detail, 'Filtro de aceite.');
  assert.equal(task.href, '/admin/analytics?ver=inventario');
});

test('una oferta que está por terminar se avisa; una terminada o sin fecha, no', () => {
  const offer = (name: string, hours: number | null) => ({ name, isActive: true, startTime: new Date(now - 90 * hour), endTime: hours === null ? null : new Date(now + hours * hour) });
  const tasks = ask({ offers: [offer('Frenos', 20), offer('Vieja', -500), offer('Siempre', null), offer('Lejana', 400)] });
  assert.deepEqual(tasks.map(({ title, detail }) => [title, detail]), [['La oferta «Frenos» está por terminar', 'Termina el 26 de diciembre.']]);
});

test('las publicaciones frenadas llevan a corregirlas', () => {
  const [task] = ask({ stopped: 3 });
  assert.deepEqual([task.title, task.href], ['3 publicaciones frenadas por Mercado Libre', '/admin/meli?ver=corregir']);
});
