import { asOwner, changeUser, removeUser } from '../save';

type Context = { params: Promise<{ id: string }> };

export const PUT = async (req: Request, { params }: Context) => asOwner(req, 'No se pudo guardar el usuario. Intenta otra vez.', async (tools) => changeUser((await params).id, await req.json(), tools));
export const DELETE = async (req: Request, { params }: Context) => asOwner(req, 'No se pudo eliminar el usuario. Intenta otra vez.', async (tools) => removeUser((await params).id, tools));
