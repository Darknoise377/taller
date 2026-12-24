// src/app/api/cuenta/verificar-compra/route.ts
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCustomerFromCookie } from "@/lib/auth/customerSession";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const productId = searchParams.get("productId")?.trim();

  if (!productId) {
    return NextResponse.json({ error: "productId requerido" }, { status: 400 });
  }

  const customer = await getCustomerFromCookie(req);
  if (!customer) {
    return NextResponse.json({ purchased: false, authenticated: false });
  }

  // Check if this customer has a completed order containing the product
  const order = await prisma.order.findFirst({
    where: {
      userId: customer.uid,
      status: { in: ["APPROVED", "SHIPPED"] },
      products: {
        some: { productId },
      },
    },
    select: { id: true },
  });

  return NextResponse.json({ purchased: !!order, authenticated: true });
}
