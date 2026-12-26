import { generateText } from 'ai';
import { NextResponse } from 'next/server';
import { getAIModel } from '@/lib/ai-provider';
import { captionPrompt } from '@/lib/panel/social';
import { rejectWithoutPanelSession } from '@/lib/security/panelSession';

export const maxDuration = 30;
const words = (value: unknown, most: number) => typeof value === 'string' ? value.trim().slice(0, most) || undefined : undefined;

/** The text of a post, written with what the store knows of what it shows. */
export async function POST(req: Request) {
  const rejected = await rejectWithoutPanelSession(req);
  if (rejected) return rejected;

  const body = await req.json().catch(() => null) as Record<string, unknown> | null, name = words(body?.name, 200);
  if (!name) return NextResponse.json({ error: 'Elige primero qué vas a publicar.' }, { status: 400 });
  try {
    const { text } = await generateText({ model: getAIModel(), prompt: captionPrompt({ name, text: words(body?.text, 5000), fact: words(body?.fact, 500) }) });
    if (!text.trim()) throw new Error('Respondió vacío');
    return NextResponse.json({ caption: text.trim() });
  } catch (error) {
    console.error('[meta/generate-caption]', error);
    return NextResponse.json({ error: 'La IA no pudo escribir el texto. Intenta otra vez.' }, { status: 502 });
  }
}
