import { NextRequest, NextResponse } from 'next/server';
import { saleAppliesToProduct } from '@/lib/store/saleAppliesToProduct';
import { prisma } from '@/lib/prisma';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const productId = searchParams.get('productId');
  const category = searchParams.get('category');

  const now = new Date();

  // Construir filtro base para ofertas activas
  const baseWhere = {
    isActive: true,
    startTime: { lte: now },
    OR: [{ endTime: null }, { endTime: { gte: now } }],
  };

  const sales = await prisma.flashSale.findMany({
    where: baseWhere,
    select: {
      id: true,
      name: true,
      discount: true,
      mode: true,
      targetPrice: true,
      appliesTo: true,
      targetCategories: true,
      targetProductIds: true,
      startTime: true,
      endTime: true,
      products: {
        select: { productId: true, targetPrice: true },
      },
    },
    orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
  });

  return NextResponse.json(productId && category
    ? sales.find(sale => saleAppliesToProduct(sale, productId, category)) ?? null
    : sales);
}
