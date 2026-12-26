// src/app/api/cuenta/pedidos/[id]/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCustomerFromCookie } from "@/lib/auth/customerSession";

export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const orderId = parseInt(id, 10);

  if (isNaN(orderId)) {
    return NextResponse.json({ error: "No encontramos ese pedido." }, { status: 400 });
  }

  const customer = await getCustomerFromCookie(req);
  if (!customer) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const order = await prisma.order.findFirst({
    where: { id: orderId, userId: customer.uid },
    select: {
      id: true,
      referenceCode: true,
      status: true,
      total: true,
      currency: true,
      paymentMethod: true,
      createdAt: true,
      updatedAt: true,
      customerName: true,
      customerEmail: true,
      phone: true,
      address: true,
      city: true,
      department: true,
      postalCode: true,
      trackingNumber: true,
      trackingUrl: true,
      products: {
        select: {
          id: true,
          quantity: true,
          unitPrice: true,
          product: {
            select: { id: true, name: true, imageUrl: true, slug: true },
          },
        },
      },
      orderCombos: {
        select: {
          id: true,
          quantity: true,
          unitPrice: true,
          combo: {
            select: { id: true, name: true, imageUrl: true, slug: true },
          },
        },
      },
    },
  });

  if (!order) {
    return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
  }

  return NextResponse.json(order);
}
