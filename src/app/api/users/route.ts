import { asOwner, createUser, listUsers } from './save';

export const GET = (req: Request) => asOwner(req, 'No se pudieron cargar los usuarios. Intenta otra vez.', listUsers);
export const POST = (req: Request) => asOwner(req, 'No se pudo crear el usuario. Intenta otra vez.', async (tools) => createUser(await req.json(), tools));
