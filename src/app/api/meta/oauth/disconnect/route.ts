import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { rejectWithoutPanelSession } from '@/lib/security/panelSession';

export async function POST(req: Request) {
  const rejected = await rejectWithoutPanelSession(req);
  if (rejected) return rejected;

  try {
    const { storeId } = await req.json();

    if (!storeId) {
      return NextResponse.json(
        { error: 'Falta la conexión que vas a quitar.' },
        { status: 400 }
      );
    }

    await prisma.metaToken.deleteMany({
      where: { storeId },
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Disconnect error:', error);
    return NextResponse.json(
      { error: 'No se pudo desconectar. Intenta otra vez.' },
      { status: 500 }
    );
  }
}