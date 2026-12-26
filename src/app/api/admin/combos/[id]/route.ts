import { answering, removeCombo, saveCombo } from '../save';

interface Context { params: Promise<{ id: string }> }

/** Changes what is sent; the rest stays as it was. */
export const PUT = (req: Request, { params }: Context) => answering(req, 'No se pudo guardar el combo. Intenta otra vez.', async () => saveCombo((await params).id, await req.json()));

export const DELETE = (req: Request, { params }: Context) => answering(req, 'No se pudo eliminar el combo. Intenta otra vez.', async () => removeCombo((await params).id));
