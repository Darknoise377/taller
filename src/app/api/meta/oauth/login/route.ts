import { randomBytes } from 'node:crypto';
import { NextResponse } from 'next/server';
import { rejectWithoutPanelSession } from '@/lib/security/panelSession';
import { META_STATE_COOKIE } from '@/lib/meta/oauthState';

const REDIRECT_URI = `${process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL}/api/meta/oauth/callback`;
const PAGE = ['pages_show_list', 'pages_manage_posts'];
/** What Instagram asks for besides. Apart, because Facebook refuses the whole connection when the app may not ask for one of them. */
const INSTAGRAM = ['pages_read_engagement', 'instagram_basic', 'instagram_content_publish'];

export async function GET(req: Request) {
  const rejected = await rejectWithoutPanelSession(req);
  if (rejected) return rejected;

  const url = new URL(req.url);
  const storeId = url.searchParams.get('storeId') || '';

  // The person pressed a link: the panel tells what is missing.
  const appId = process.env.META_APP_ID;
  if (!appId) return NextResponse.redirect(new URL('/admin/meta?meta_error=not_configured', url.origin));

  const authUrl = new URL('https://www.facebook.com/v22.0/dialog/oauth');
  authUrl.searchParams.set('client_id', appId);
  authUrl.searchParams.set('redirect_uri', REDIRECT_URI);
  authUrl.searchParams.set('scope', [...PAGE, ...(url.searchParams.get('instagram') ? INSTAGRAM : [])].join(','));
  // Facebook returns this value untouched: only the browser that started here can finish the connection.
  const state = JSON.stringify({ storeId, nonce: randomBytes(24).toString('base64url') });
  authUrl.searchParams.set('state', state);

  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set(META_STATE_COOKIE, state, {
    httpOnly: true,
    secure: true,
    sameSite: 'lax',
    path: '/api/meta/oauth',
    maxAge: 600, // 10 minutes — enough time to complete OAuth
  });
  return res;
}