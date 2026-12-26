import { answering, copyCombo } from '../../save';

export const POST = (req: Request, { params }: { params: Promise<{ id: string }> }) => answering(req, 'No se pudo copiar el combo. Intenta otra vez.', async () => copyCombo((await params).id));
