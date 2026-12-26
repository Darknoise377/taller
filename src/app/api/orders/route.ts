// src/app/api/orders/route.ts

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { PaymentMethod, Prisma } from '@prisma/client';
import { rateLimit } from '@/lib/rateLimit';
import { getCustomerFromCookie } from '@/lib/auth/customerSession';
import { ORDER_VIEW, orderView } from '@/lib/panel/orderView';
import {
  createOrderWithStock,
  createOrderErrorToHttpMessage,
  CreateOrderError,
} from '@/lib/orders/createOrder';
import { z } from 'zod';

const createOrderSchema = z.object({
  products: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().positive(),
      }),
    )
    .optional()
    .default([]),
  combos: z
    .array(
      z.object({
        comboId: z.string().min(1),
        quantity: z.number().int().positive(),
      }),
    )
    .optional()
    .default([]),
  paymentMethod: z.nativeEnum(PaymentMethod),
  customerName: z.string().trim().min(1, 'Escribe tu nombre.').max(200),
  customerEmail: z.string().trim().email('Revisa tu correo: parece que le falta algo.').max(254),
  address: z.string().trim().min(1, 'Escribe la dirección de entrega.').max(500),
  city: z.string().trim().min(1, 'Escribe la ciudad.').max(200),
  department: z.string().trim().max(200).optional(),
  state: z.string().trim().max(200).optional(),
  phone: z.string().trim().min(1, 'Escribe tu teléfono.').max(30),
  postalCode: z.string().trim().max(20).optional(),
  cedula: z.string().trim().max(30).optional(),
  sellerId: z.string().trim().optional(),
  promoCodeApplied: z.string().trim().optional(),
});

/**
 * GET /api/orders
 * Devuelve órdenes paginadas. Acepta ?page=1&limit=50
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const page = Math.max(1, Number(url.searchParams.get('page') || '1'));
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get('limit') || '100')));
    const skip = (page - 1) * limit;

    const [orders, total, unsent] = await Promise.all([
      prisma.order.findMany({
        select: ORDER_VIEW,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.order.count(),
      prisma.order.findMany({ where: { rawResponse: { path: ['emailQueue', '0'], not: Prisma.AnyNull } }, select: { id: true } }),
    ]);
    const waiting = new Set(unsent.map(({ id }) => id));

    return NextResponse.json({ items: orders.map((order) => ({ ...orderView(order), unsent: waiting.has(order.id) })), total, page, limit }, { status: 200, headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('❌ Error al obtener órdenes:', error);
    return NextResponse.json({ message: 'No se pudieron cargar los pedidos. Intenta otra vez.' }, { status: 500 });
  }
}

/**
 * POST /api/orders
 * Crea una nueva orden (precios y stock validados en servidor).
 */
export async function POST(req: Request) {
  try {
    const limit = await rateLimit(req, {
      keyPrefix: 'orders-create',
      windowMs: 60 * 1000,
      max: 20,
    });
    if (!limit.ok) {
      return NextResponse.json(
        { message: 'Demasiados intentos. Espera unos minutos y vuelve a probar.' },
        {
          status: 429,
          headers: {
            'Retry-After': String(limit.retryAfterSeconds ?? 60),
            'X-RateLimit-Limit': String(limit.limit),
            'X-RateLimit-Remaining': String(limit.remaining),
            'X-RateLimit-Reset': String(Math.ceil(limit.resetAt / 1000)),
          },
        },
      );
    }

    const parseResult = createOrderSchema.safeParse(await req.json());
    if (!parseResult.success) {
      const message = parseResult.error.issues[0]?.message ?? 'Revisa los datos del pedido.';
      return NextResponse.json({ message }, { status: 400 });
    }

    const {
      products,
      combos,
      paymentMethod,
      customerName,
      customerEmail,
      address,
      city,
      department,
      state,
      postalCode,
      phone,
      cedula,
      sellerId,
      promoCodeApplied,
    } = parseResult.data;

    if (products.length === 0 && combos.length === 0) {
      return NextResponse.json(
        { message: 'Tu carrito está vacío.' },
        { status: 400 },
      );
    }

    const { order } = await createOrderWithStock({
      products,
      combos,
      paymentMethod,
      customerName,
      customerEmail,
      address,
      city,
      department: department ?? state,
      postalCode,
      phone,
      cedula,
      userId: (await getCustomerFromCookie(req))?.uid,
      sellerId,
      promoCodeApplied,
      sendConfirmationEmail: true,
    });

    // Only what the buyer needs to go and pay: the full order carries the cost of each part and the seller.
    const { id, referenceCode, status, total } = order;
    return NextResponse.json({ id, referenceCode, status, total }, { status: 201 });
  } catch (error) {
    const known = error instanceof CreateOrderError;
    if (!known) console.error('❌ Error al crear orden:', error);
    return NextResponse.json({ message: createOrderErrorToHttpMessage(error) }, { status: known ? 400 : 500 });
  }
}
