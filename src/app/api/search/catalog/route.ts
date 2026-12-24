import { NextResponse } from 'next/server';
import { getProductsForHomeSearch } from '@/lib/seo/queries';

// Saved like a page: it is written once and dropped when a product changes (see refreshStorefront).
export const dynamic = 'force-static';
export const revalidate = 600;

// GET /api/search/catalog - Nombres y precios para las sugerencias del buscador de la portada
export async function GET() {
  return NextResponse.json(await getProductsForHomeSearch());
}
