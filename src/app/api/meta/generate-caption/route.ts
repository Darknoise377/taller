import { NextResponse } from 'next/server';
import { generateText } from 'ai';
import { getAIModel } from '@/lib/ai-provider';
import { rejectWithoutPanelSession } from '@/lib/security/panelSession';

export async function POST(req: Request) {
  const rejected = await rejectWithoutPanelSession(req);
  if (rejected) return rejected;

  const { name, description, productUrl } = await req.json();

  if (!name) {
    return NextResponse.json({ error: 'Nombre del producto requerido' }, { status: 400 });
  }

  const APP_URL = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || 'https://www.motoservicioayr.com';

  const prompt = `Eres un experto en redes sociales para una tienda de repuestos de motos en Colombia.
Genera una descripción corta (máximo 200 caracteres) para publicar en Facebook/Instagram.

Incluye:
- Tono comercial y atractivo
- 1-2 emojis relevantes (motocicleta, herramienta, flecha)
- Hashtags: #Repuestos #Motos #Taller (máximo 3)
- Link: ${productUrl || APP_URL}
- Dirección física: Bogotá, Colombia (si no hay link)
- NO menciones precios explícitos

Producto: ${name}
${description ? `Detalles: ${description.substring(0, 100)}` : ''}

Responde SOLO el texto de la publicación.`;

  try {
    const { text } = await generateText({
      model: getAIModel(),
      prompt,
    });

    return NextResponse.json({ caption: text.trim() });
  } catch (err) {
    console.error('[meta/generate-caption] AI error:', err);
    return NextResponse.json({ error: 'Error al generar descripción' }, { status: 500 });
  }
}