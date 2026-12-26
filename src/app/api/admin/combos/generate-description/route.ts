import { NextResponse } from 'next/server';
import { generateText } from 'ai';
import { getAIModel } from '@/lib/ai-provider';
import { comboPrompt } from '@/lib/panel/combos';
import { answering } from '../save';

export const maxDuration = 30;

/** A name and a description from what the combo has. */
export const POST = (req: Request) => answering(req, 'La IA no pudo escribir ahora. Intenta otra vez.', async () => {
  const { items, gift } = await req.json() as { items?: unknown; gift?: unknown };
  const pieces = (Array.isArray(items) ? items : []).filter((item): item is string => typeof item === 'string' && !!item.trim()).slice(0, 20).map((item) => item.slice(0, 200));
  if (!pieces.length) return { answer: NextResponse.json({ error: 'Elige primero los repuestos que trae.' }, { status: 400 }) };
  const { text } = await generateText({ model: getAIModel(), prompt: comboPrompt({ items: pieces, gift: gift === true }) });
  const [name, ...rest] = text.trim().split('\n'), description = rest.join('\n').trim();
  if (!description) throw new Error('La respuesta llegó sin descripción');
  return { answer: NextResponse.json({ name: name.replace(/^[\s"«*#]+|[\s"»*]+$/g, ''), description }) };
});
