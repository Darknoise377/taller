/**
 * GET /api/meli/config   – returns current MeliConfig row
 * PUT /api/meli/config   – updates markupPercent, fixedCostCOP, defaultListingType, categoryMap
 */
import { z } from 'zod';
import { normalizeListingType } from '@/lib/meli/priceModel';
import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { prisma } from '@/lib/prisma';
import { verifyAdminToken } from '@/lib/auth';
import { COOKIE_NAME } from '@/config/admin';

const configUpdate = z.object({
  extraMarginPercent: z.number().min(0).lt(80).optional(),
  fixedCostMode: z.enum(['operating', 'shipping', 'unconfirmed']).optional(),
  logisticType: z.string().regex(/^[a-z_]{2,45}$/).nullable().optional(),
  fixedCostCOP: z.number().nonnegative().optional(),
  meliShippingCostCOP: z.number().nonnegative().optional(),
  freeShippingThresholdCOP: z.number().nonnegative().optional(),
  defaultListingType: z.enum(['free', 'gold_special', 'gold_pro', 'gold_premium']).transform(normalizeListingType).optional(),
  freeInstallments: z.union([z.literal(3), z.literal(6)]).optional(),
  categoryMap: z.record(z.string(), z.string()).optional(),
});

async function requireAdmin() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  try { await verifyAdminToken(token); return true; } catch { return null; }
}

export async function GET() {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const config = await prisma.meliConfig.findUnique({ where: { id: 1 } });
  return NextResponse.json(config ?? {
    id: 1, fixedCostMode: "unconfirmed", extraMarginPercent: 0, fixedCostCOP: 3500,
    defaultListingType: 'gold_special', freeInstallments: 3,
    meliShippingCostCOP: 10000, freeShippingThresholdCOP: 60000,
    categoryMap: {},
  });
}

export async function PUT(req: Request) {
  if (!(await requireAdmin())) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });

  const parsed = configUpdate.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Revisa los importes, las cuotas y el tipo de publicación.' }, { status: 400 });
  }

  const {
    extraMarginPercent,
    fixedCostCOP,
    defaultListingType,
    freeInstallments,
    meliShippingCostCOP,
    freeShippingThresholdCOP,
    categoryMap,
  } = parsed.data;

  const config = await prisma.meliConfig.upsert({
    where: { id: 1 },
    create: {
      id: 1,
      fixedCostMode: parsed.data.fixedCostMode,
      logisticType: parsed.data.logisticType,
      extraMarginPercent: extraMarginPercent ?? 0,
      fixedCostCOP: fixedCostCOP ?? 3500,
      defaultListingType: defaultListingType ?? 'gold_special',
      freeInstallments: freeInstallments ?? 3,
      meliShippingCostCOP: meliShippingCostCOP ?? 10000,
      freeShippingThresholdCOP: freeShippingThresholdCOP ?? 60000,
      categoryMap: categoryMap ?? {},
    },
    update: {
      fixedCostMode: parsed.data.fixedCostMode,
      logisticType: parsed.data.logisticType,
      ...(extraMarginPercent !== undefined && { extraMarginPercent }),
      ...(fixedCostCOP !== undefined && { fixedCostCOP }),
      ...(defaultListingType !== undefined && { defaultListingType }),
      ...(freeInstallments !== undefined && { freeInstallments }),
      ...(meliShippingCostCOP !== undefined && { meliShippingCostCOP }),
      ...(freeShippingThresholdCOP !== undefined && { freeShippingThresholdCOP }),
      ...(categoryMap !== undefined && { categoryMap }),
    },
  });

  return NextResponse.json(config);
}
