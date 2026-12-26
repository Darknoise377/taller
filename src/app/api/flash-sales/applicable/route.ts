import { NextResponse } from 'next/server';
import { getActiveOffers } from '@/lib/store/getActiveOffers';

/** The offers of this moment, for a page that was saved some minutes ago. */
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(await getActiveOffers());
}
