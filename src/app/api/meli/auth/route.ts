/**
 * GET /api/meli/auth
 * Redirects the admin to the MeLi OAuth authorization page.
 */
import { NextResponse, type NextRequest } from 'next/server';
import { buildAuthUrl, generateCodeVerifier } from '@/lib/meli/auth';
import { verifyAdminToken } from '@/lib/auth';
import { COOKIE_NAME } from '@/config/admin';

export async function GET(req: NextRequest) {
  const token = req.cookies.get(COOKIE_NAME)?.value;
  if (!token) return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  try {
    await verifyAdminToken(token);
  } catch {
    return NextResponse.json({ error: 'No autorizado' }, { status: 401 });
  }

  try {
    const codeVerifier = generateCodeVerifier();
    const url = buildAuthUrl(codeVerifier);
    const res = NextResponse.redirect(url);
    res.cookies.set('meli_pkce_verifier', codeVerifier, {
      httpOnly: true,
      secure: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 600, // 10 minutes — enough time to complete OAuth
    });
    return res;
  } catch (err) {
    // The person pressed a link: the panel tells what is missing.
    console.error('[meli/auth]', err);
    return NextResponse.redirect(new URL('/admin/meli?error=not_configured', req.url));
  }
}
