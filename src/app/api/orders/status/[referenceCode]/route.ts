import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { canStillBePaid } from "@/lib/orders/wompiPayment";

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ referenceCode: string }> }
) {
  try {
    const code = (await context.params).referenceCode?.trim().replace(/^#/, "");
    if (!code) {
      return NextResponse.json({ message: "Referencia requerida" }, { status: 400 });
    }

    // Web orders have a lowercase code and the AR-… ones an uppercase code; people type them either way.
    const order = await prisma.order.findFirst({
      where: { referenceCode: { in: [code, code.toLowerCase(), code.toUpperCase()] } },
      select: { referenceCode: true, status: true, updatedAt: true, paymentMethod: true, transactionId: true },
    });

    if (!order) {
      return NextResponse.json({ message: "Orden no encontrada" }, { status: 404 });
    }

    // Anyone with the code reads this: nothing else about the order goes out.
    const { referenceCode, status, updatedAt } = order;
    return NextResponse.json({ referenceCode, status, updatedAt, payable: canStillBePaid(order) });
  } catch (error) {
    console.error("Error consultando estado de orden:", error);
    return NextResponse.json({ message: "Error interno del servidor" }, { status: 500 });
  }
}
