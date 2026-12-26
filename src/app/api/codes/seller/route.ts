import { answering, removeSeller, saveSeller } from '../save';

const FAILED = 'No se pudo guardar el vendedor. Intenta otra vez.';

export const POST = (req: Request) => answering(FAILED, async () => saveSeller(undefined, await req.json()));

/** `id` and only what changes. */
export const PUT = (req: Request) => answering(FAILED, async () => {
  const { id, ...body } = await req.json();
  return saveSeller(String(id ?? 'ninguno'), body);
});

export const DELETE = (req: Request) => answering('No se pudo eliminar el vendedor. Intenta otra vez.', async () => removeSeller(String((await req.json()).id)));
