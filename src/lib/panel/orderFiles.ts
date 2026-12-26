import type { Workbook } from 'exceljs';
import type { jsPDF } from 'jspdf';
import { PaymentMethodLabels } from '@/constants/order';
import { CONTACT } from '@/lib/store/contact';
import { formatCurrency } from '@/utils/formatCurrency';
import { accounts, stateOf, toShip, type PanelOrder } from './orders';
import { dayName } from './period';
import { addSheet, MONEY, newBook, type Column } from './sheet';

const TIME = 'dd/mm/yyyy hh:mm';
/** Excel keeps no time zone: it receives the clock of Colombia. */
const clock = (moment: string) => new Date(Date.parse(moment) - 5 * 3_600_000);

const ORDERS: Column<PanelOrder>[] = [
  { name: 'Pedido', width: 9, value: ({ id }) => id },
  { name: 'Fecha', width: 17, format: TIME, value: ({ createdAt }) => clock(createdAt) },
  { name: 'Estado', width: 16, value: (order) => stateOf(order).label },
  { name: 'Pago', width: 15, value: ({ paymentMethod }) => PaymentMethodLabels[paymentMethod] },
  { name: 'Cliente', width: 26, value: ({ customer }) => customer.name },
  { name: 'Celular', width: 15, value: ({ customer }) => customer.phone },
  { name: 'Correo', width: 30, value: ({ customer }) => customer.email },
  { name: 'Cédula', width: 14, value: ({ customer }) => customer.document },
  { name: 'Dirección', width: 36, value: ({ delivery }) => delivery?.address ?? null },
  { name: 'Ciudad', width: 18, value: ({ delivery }) => delivery?.city ?? null },
  { name: 'Departamento', width: 18, value: ({ delivery }) => delivery?.department ?? null },
  { name: 'Repuestos', width: 14, format: MONEY, value: (order) => accounts(order).goods },
  { name: 'Descuento', width: 14, format: MONEY, value: (order) => accounts(order).discount },
  { name: 'Envío', width: 12, format: MONEY, value: ({ shipping }) => shipping },
  { name: 'Total', width: 14, format: MONEY, value: ({ total }) => total },
  { name: 'Guía', width: 18, value: ({ tracking }) => tracking.number },
  { name: 'Vendedor', width: 18, value: ({ seller }) => seller },
  { name: 'Código', width: 14, value: ({ coupon }) => coupon },
  { name: 'Referencia', width: 26, value: ({ reference }) => reference },
];

type Sold = { order: PanelOrder; line: PanelOrder['lines'][number] };
const LINES: Column<Sold>[] = [
  { name: 'Pedido', width: 9, value: ({ order }) => order.id },
  { name: 'Fecha', width: 17, format: TIME, value: ({ order }) => clock(order.createdAt) },
  { name: 'Cliente', width: 26, value: ({ order }) => order.customer.name },
  { name: 'Repuesto', width: 52, value: ({ line }) => line.name },
  { name: 'Unidades', width: 10, value: ({ line }) => line.units },
  { name: 'Precio pagado', width: 15, format: MONEY, value: ({ line }) => line.price },
  { name: 'Subtotal', width: 15, format: MONEY, value: ({ line }) => line.price * line.units },
];

/** Two sheets: one row for each order, and one for each thing that was sold. */
export async function ordersWorkbook(orders: PanelOrder[]): Promise<Workbook> {
  const book = await newBook();
  addSheet(book, 'Pedidos', ORDERS, orders);
  addSheet(book, 'Repuestos vendidos', LINES, orders.flatMap((order) => order.lines.map((line) => ({ order, line }))));
  return book;
}

/** The fonts that every PDF reader has only know the letters of western Europe. */
const written = (text: string) => text.normalize('NFC').replace(/\u00a0/g, ' ').replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\x20-\xff]/g, '');

/** One page for each order: above, what is stuck to the parcel; below, what to put in it. */
export async function packingSlips(orders: PanelOrder[]): Promise<jsPDF> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'mm', format: 'letter' });
  const LEFT = 18, WIDTH = doc.internal.pageSize.getWidth() - 2 * LEFT, BOTTOM = doc.internal.pageSize.getHeight() - 18;
  let y = 0;
  const write = (text: string, size: number, { bold = false, left = LEFT, gap = 2 } = {}) => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size);
    const height = size * 0.42;
    for (const line of doc.splitTextToSize(written(text), WIDTH - (left - LEFT)) as string[]) {
      if (y + height > BOTTOM) { doc.addPage(); y = 18; }
      y += height;
      doc.text(line, left, y);
    }
    y += gap;
  };

  orders.forEach((order, index) => {
    const { customer, delivery, lines, note } = order;
    if (index) doc.addPage();
    y = 16;
    write(`De: Taller A&R, ${CONTACT.street}, ${CONTACT.town}. Cel. ${CONTACT.phone}`, 10, { gap: 8 });
    write('Para', 11, { gap: 1 });
    write(customer.name, 24, { bold: true, gap: 3 });
    if (customer.phone) write(`Cel. ${customer.phone}`, 16);
    if (customer.document) write(`C.C. ${customer.document}`, 12);
    y += 2;
    if (delivery) {
      write(delivery.address, 17, { gap: 3 });
      write([delivery.city, delivery.department].filter(Boolean).join(', '), 20, { bold: true, gap: 4 });
    } else write(note ?? 'La entrega se coordina con el cliente', 15, { gap: 4 });
    if (order.status === 'PENDING' && toShip(order)) {
      const top = y;
      y += 3;
      write(`Cobrar al entregar: ${formatCurrency(order.total)}`, 17, { bold: true, left: LEFT + 5, gap: 4 });
      doc.setLineWidth(0.6).rect(LEFT, top, WIDTH, y - top);
    }
    y += 8;
    doc.setLineWidth(0.2).setLineDashPattern([2, 2], 0).line(LEFT, y, LEFT + WIDTH, y).setLineDashPattern([], 0);
    y += 8;
    write(`Pedido ${order.id}, ${dayName(Date.parse(order.createdAt))}`, 13, { bold: true, gap: 5 });
    for (const { name, units } of lines) {
      if (y + 8 > BOTTOM) { doc.addPage(); y = 18; }
      doc.rect(LEFT, y, 5, 5);
      write(`${units} ${units === 1 ? 'unidad' : 'unidades'}, ${name}`, 12, { left: LEFT + 9, gap: 5 });
    }
  });
  return doc;
}
