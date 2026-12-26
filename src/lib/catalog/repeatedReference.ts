import { NextResponse } from 'next/server';

/** The database refuses two parts with the same reference. Says which one it is, instead of «could not be saved». */
export function repeatedReference(error: unknown, sku: unknown) {
  if ((error as { code?: string } | null)?.code !== 'P2002' || typeof sku !== 'string') return undefined;
  return NextResponse.json({ error: `Otro repuesto ya tiene la referencia «${sku}». Búscala en la lista o escribe otra.` }, { status: 409 });
}
