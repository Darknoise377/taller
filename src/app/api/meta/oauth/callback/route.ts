/**
 * GET /api/meta/oauth/callback
 * Facebook sends the browser back here after the page is authorized.
 *
 * Only the administrator who started the connection can finish it: the code can come from any
 * browser, and saving it would make the store publish on someone else's page.
 */
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getRequestActorFromCookie } from '@/lib/security/auditDb';
import { META_STATE_COOKIE } from '@/lib/meta/oauthState';
import {
  exchangeForLongLivedToken,
  fetchPageTokens,
  fetchInstagramAccountId,
} from '@/lib/meta/graphApi';

const APP_URL = process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL;

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const finish = (result: string) => {
    const res = NextResponse.redirect(new URL(`/admin/meta?${result}`, url.origin));
    res.cookies.set(META_STATE_COOKIE, '', { path: '/api/meta/oauth', maxAge: 0 });
    return res;
  };
  const code = url.searchParams.get('code');
  const stateParam = url.searchParams.get('state');
  const error = url.searchParams.get('error');

  if (error || !code) {
    return finish('meta_error=not_authorized');
  }

  if (!(await getRequestActorFromCookie(req))) {
    return finish('meta_error=unauthorized');
  }

  const expectedState = req.cookies.get(META_STATE_COOKIE)?.value;
  if (!expectedState || stateParam !== expectedState) {
    return finish('meta_error=state_mismatch');
  }

  const APP_ID = process.env.META_APP_ID;
  const APP_SECRET = process.env.META_APP_SECRET;

  if (!APP_ID || !APP_SECRET) return finish('meta_error=not_configured');

  const { storeId } = JSON.parse(expectedState) as { storeId?: string };
  if (!storeId) return finish('meta_error=state_mismatch');

  const params = new URLSearchParams({
    client_id: APP_ID,
    client_secret: APP_SECRET,
    redirect_uri: `${APP_URL}/api/meta/oauth/callback`,
    code,
  });

  const tokenRes = await fetch(
    `https://graph.facebook.com/v22.0/oauth/access_token?${params}`
  );

  if (!tokenRes.ok) {
    const errorText = await tokenRes.text();
    console.error('OAuth token error:', errorText);
    return finish('meta_error=token_exchange_failed');
  }

  const tokenData = await tokenRes.json();
  const shortLivedToken = tokenData.access_token;

  const longLived = await exchangeForLongLivedToken(shortLivedToken);
  if (!longLived) {
    return finish('meta_error=long_lived_exchange_failed');
  }

  const pages = await fetchPageTokens(longLived.accessToken);
  if (!pages || pages.length === 0) {
    return finish('meta_error=no_pages_found');
  }

  // Who manages several pages goes on with the one that was connected.
  const before = await prisma.metaToken.findUnique({ where: { storeId }, select: { pageId: true } });
  const page = pages.find(({ pageId }) => pageId === before?.pageId) ?? pages[0];
  const instagramAccountId = await fetchInstagramAccountId(
    page.pageAccessToken,
    page.pageId
  );

  await prisma.metaToken.upsert({
    where: { storeId },
    create: {
      storeId,
      userAccessToken: longLived.accessToken,
      pageAccessToken: page.pageAccessToken,
      pageId: page.pageId,
      instagramAccountId: instagramAccountId ?? undefined,
      expiresAt: longLived.expiresAt,
    },
    update: {
      userAccessToken: longLived.accessToken,
      pageAccessToken: page.pageAccessToken,
      pageId: page.pageId,
      instagramAccountId: instagramAccountId ?? undefined,
      expiresAt: longLived.expiresAt,
      isValid: true,
    },
  });

  return finish('meta_success=connected');
}