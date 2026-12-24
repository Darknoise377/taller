import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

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
      select: { referenceCode: true, status: true, updatedAt: true },
    });

    if (!order) {
      return NextResponse.json({ message: "Orden no encontrada" }, { status: 404 });
    }

    return NextResponse.json(order, { status: 200 });
  } catch (error) {
    console.error("Error consultando estado de orden:", error);
    return NextResponse.json({ message: "Error interno del servidor" }, { status: 500 });
  }
}
