// src/app/api/cuenta/pedidos/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCustomerFromCookie } from "@/lib/auth/customerSession";

export async function GET(req: Request) {
  const customer = await getCustomerFromCookie(req);
  if (!customer) {
    return NextResponse.json({ error: "No autenticado" }, { status: 401 });
  }

  const orders = await prisma.order.findMany({
    where: { userId: customer.uid },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      referenceCode: true,
      total: true,
      status: true,
      createdAt: true,
      products: {
        select: { id: true, quantity: true, product: { select: { id: true, name: true } } },
      },
    },
  });

  return NextResponse.json(orders);
}
