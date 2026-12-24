import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { chatSaleEmail } from '@/lib/email/orderEmails';
import { PANEL_LINK } from '@/lib/orders/restoreStock';
import { rejectWithoutPanelSession } from '@/lib/security/panelSession';

export async function POST(req: Request) {
  try {
    // 1. Verificar autenticación de administrador
    const rejected = await rejectWithoutPanelSession(req);
    if (rejected) return rejected;

    // 2. Parsear el cuerpo de la petición
    const body = await req.json();
    const {
      productId,
      unitPrice,
      quantity,
      shippingCost,
      customerName,
      customerPhone,
      customerEmail,
      notes,
    } = body;

    if (!productId || typeof productId !== 'string') {
      return NextResponse.json({ error: 'ID de producto requerido' }, { status: 400 });
    }

    // 3. Buscar el producto en la base de datos
    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        name: true,
        price: true,
        currency: true,
        stock: true,
        imageUrl: true,
        images: true,
        sku: true,
      },
    });

    if (!product) {
      return NextResponse.json({ error: 'Producto no encontrado' }, { status: 404 });
    }

    const qty = Math.max(1, Number(quantity) || 1);
    const price = typeof unitPrice === 'number' && unitPrice > 0 ? unitPrice : product.price;
    const shipping = Math.max(0, Number(shippingCost) || 0);
    const total = price * qty + shipping;
    const currency = product.currency || 'COP';

    // Generar código de referencia único tipo AR-WA-XXXXX
    const referenceCode = `${PANEL_LINK}${Date.now().toString(36).toUpperCase()}-${Math.random()
      .toString(36)
      .slice(2, 6)
      .toUpperCase()}`;

    const cleanPhone = (customerPhone || '').replace(/[^\d+]/g, '');

    // 4. Crear la orden en la base de datos (con status PENDING y método WOMPI)
    // Se permite crearla aunque stock sea 0 (para ventas de productos agotados o bajo pedido):
    // por eso no aparta unidades. Se toman al recibir el pago.
    const order = await prisma.order.create({
      data: {
        referenceCode,
        total,
        shippingCost: shipping,
        currency,
        status: 'PENDING',
        paymentMethod: 'WOMPI',
        stockRestoredAt: new Date(),
        customerName:
          customerName?.trim() ||
          (cleanPhone ? `Cliente WhatsApp (${cleanPhone})` : 'Venta WhatsApp / Directa'),
        customerEmail: customerEmail?.trim() || chatSaleEmail(),
        phone: cleanPhone || '3000000000',
        address: notes?.trim()
          ? `Venta WhatsApp: ${notes.trim()}`
          : 'Venta directa por WhatsApp - Coordinar entrega',
        city: 'Por coordinar',
        department: 'Colombia',
        products: {
          create: [
            {
              productId: product.id,
              quantity: qty,
              unitPrice: price,
            },
          ],
        },
      },
      select: {
        id: true,
        referenceCode: true,
        total: true,
        currency: true,
      },
    });

    // 5. Determinar la URL base del sitio
    const reqUrl = new URL(req.url);
    const baseUrl =
      process.env.NEXT_PUBLIC_BASE_URL?.trim() || `${reqUrl.protocol}//${reqUrl.host}`;

    // Abre el cobro con nuestra referencia, que es como Wompi avisa a qué pedido pertenece el pago.
    // Los enlaces que crea Wompi llevan otra referencia: el pago llegaría sin saberse de quién es.
    const paymentUrl = `${baseUrl}/api/wompi/redirect?ref=${order.referenceCode}`;

    // 6. Preparar mensaje profesional para WhatsApp
    const formattedTotal = new Intl.NumberFormat('es-CO', {
      style: 'currency',
      currency: 'COP',
      maximumFractionDigits: 0,
    }).format(total);

    const formattedShipping =
      shipping > 0
        ? new Intl.NumberFormat('es-CO', {
            style: 'currency',
            currency: 'COP',
            maximumFractionDigits: 0,
          }).format(shipping)
        : null;

    const greeting = customerName?.trim() ? `¡Hola ${customerName.trim()}! 👋` : '¡Hola! 👋';
    const waMessage =
      `${greeting}\n` +
      `Te comparto tu enlace de pago seguro de *Motoservicio Taller A&R* 🏍️💨\n\n` +
      `📦 *Producto:* ${product.name}\n` +
      `🔢 *Cantidad:* ${qty}\n` +
      (formattedShipping ? `🚚 *Envío:* ${formattedShipping}\n` : '') +
      `💰 *Total a pagar:* ${formattedTotal} COP\n\n` +
      `👉 *Paga aquí de forma 100% segura (Wompi):*\n` +
      `${paymentUrl}\n\n` +
      `_(Acepta Nequi, PSE, Bancolombia y Tarjeta de Crédito/Débito)_\n` +
      `¡Quedamos muy atentos a tu confirmación para proceder con el alistamiento! 🙌`;

    return NextResponse.json({
      success: true,
      paymentUrl,
      referenceCode: order.referenceCode,
      orderId: order.id,
      total,
      currency,
      waMessage,
      customerPhone: cleanPhone,
    });
  } catch (error) {
    console.error('Error al generar link de pago:', error);
    return NextResponse.json({ error: 'Error interno del servidor' }, { status: 500 });
  }
}
