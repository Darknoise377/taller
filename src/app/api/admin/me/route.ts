import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { COOKIE_NAME } from '@/config/admin';
import { getJwtCookieMaxAgeSeconds } from '@/lib/auth/jwt';
import { whoIs } from './session';

const cookie = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax' as const, path: '/' };

/** Who is using the panel. A session that no longer opens it is taken away. */
export async function GET() {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return NextResponse.json({ user: null }, { status: 401 });
  try {
    const found = await whoIs(token);
    const answer = NextResponse.json({ user: found?.user ?? null }, { status: found ? 200 : 401 });
    if (!found) answer.cookies.set(COOKIE_NAME, '', { ...cookie, maxAge: 0 });
    else if (found.renewed) answer.cookies.set(COOKIE_NAME, found.renewed, { ...cookie, maxAge: getJwtCookieMaxAgeSeconds() });
    return answer;
  } catch (error) {
    // Without the database nobody loses the session.
    console.error('[sesión] No se pudo comprobar:', error);
    return NextResponse.json({ error: 'No se pudo comprobar tu sesión.' }, { status: 503 });
  }
}
