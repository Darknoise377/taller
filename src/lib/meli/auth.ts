/**
 * Mercado Libre OAuth 2.0 helpers.
 * Handles token exchange, refresh (access_token expires every 6h),
 * and secure persistence in the MeliToken singleton row.
 */
import { randomBytes, createHash } from 'crypto';
import { prisma } from '@/lib/prisma';
import { MeliApiError } from './errors';

const MELI_AUTH_URL = 'https://auth.mercadolibre.com.co/authorization';
const MELI_TOKEN_URL = 'https://api.mercadolibre.com/oauth/token';
const MELI_API_BASE = 'https://api.mercadolibre.com';

// Refresh 5 minutes before real expiry to avoid race conditions.
const REFRESH_BUFFER_MS = 5 * 60 * 1000;

export interface MeliTokenRow {
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
  meliUserId: string;
  nickname?: string | null;
}

// ─── PKCE helpers ────────────────────────────────────────────────────────────
export function generateCodeVerifier(): string {
  return randomBytes(32).toString('base64url'); // 43-char URL-safe string
}

export function generateCodeChallenge(verifier: string): string {
  return createHash('sha256').update(verifier).digest('base64url');
}

// ─── Build the OAuth redirect URL ────────────────────────────────────────────
export function buildAuthUrl(codeVerifier: string): string {
  const appId = process.env.MELI_APP_ID;
  const redirectUri = process.env.MELI_REDIRECT_URI;
  if (!appId || !redirectUri) throw new Error('MELI_APP_ID / MELI_REDIRECT_URI not set');

  const params = new URLSearchParams({
    response_type: 'code',
    client_id: appId,
    redirect_uri: redirectUri,
    code_challenge: generateCodeChallenge(codeVerifier),
    code_challenge_method: 'S256',
  });
  return `${MELI_AUTH_URL}?${params.toString()}`;
}

// ─── Exchange authorization code for tokens ───────────────────────────────────
export async function exchangeCode(code: string, codeVerifier: string): Promise<void> {
  const appId = process.env.MELI_APP_ID;
  const secret = process.env.MELI_SECRET_KEY;
  const redirectUri = process.env.MELI_REDIRECT_URI;
  if (!appId || !secret || !redirectUri) {
    throw new Error('MELI_APP_ID / MELI_SECRET_KEY / MELI_REDIRECT_URI not set');
  }

  const res = await fetch(MELI_TOKEN_URL, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: appId,
      client_secret: secret,
      code,
      redirect_uri: redirectUri,
      code_verifier: codeVerifier,
    }),
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Mercado Libre token exchange failed: ${err}`);
  }

  const data = await res.json() as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
    user_id: number;
  };

  // Fetch seller nickname
  const userRes = await fetch(`${MELI_API_BASE}/users/${data.user_id}`, {
    headers: { Authorization: `Bearer ${data.access_token}` },
  });
  const userData = userRes.ok ? (await userRes.json() as { nickname?: string }) : {};

  const expiresAt = new Date(Date.now() + data.expires_in * 1000);

  await prisma.meliToken.upsert({
    where: { id: 1 },
    create: {
      id: 1,
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt,
      meliUserId: String(data.user_id),
      nickname: userData.nickname ?? null,
    },
    update: {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiresAt,
      meliUserId: String(data.user_id),
      nickname: userData.nickname ?? null,
    },
  });
}

// ─── Silently refresh if the token is near expiry ────────────────────────────
// MeLi accepts each refresh token once, so parallel requests must share one renewal.
let renewal: Promise<MeliTokenRow> | undefined;
function renew(token: MeliTokenRow): Promise<MeliTokenRow> {
  renewal ??= refreshAccessToken(token).finally(() => { renewal = undefined; });
  return renewal;
}

/** The token another instance saved while this one was trying to renew it. */
async function renewedElsewhere(used: string, tries = 4): Promise<MeliTokenRow | null> {
  for (let n = 0; n < tries; n++) {
    if (n) await new Promise(resolve => setTimeout(resolve, 500));
    const stored = await prisma.meliToken.findUnique({ where: { id: 1 } });
    if (!stored) return null;
    if (stored.refreshToken !== used && stored.expiresAt.getTime() > Date.now()) return stored;
  }
  return null;
}

async function refreshAccessToken(token: MeliTokenRow): Promise<MeliTokenRow> {
  const appId = process.env.MELI_APP_ID;
  const secret = process.env.MELI_SECRET_KEY;
  if (!appId || !secret) throw new Error('MELI_APP_ID / MELI_SECRET_KEY not set');

  const res = await fetch(MELI_TOKEN_URL, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: appId,
      client_secret: secret,
      refresh_token: token.refreshToken,
    }),
    // Generous: MeLi may use up the refresh token even if this side stops waiting.
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    const other = await renewedElsewhere(token.refreshToken);
    if (other) return other;
    // A rejected refresh token means the seller has to authorize the app again.
    throw new MeliApiError(res.status < 500 && res.status !== 429 ? 401 : res.status, 'Mercado Libre no renovó la conexión → ' + res.status);
  }

  const data = await res.json() as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
  };

  const expiresAt = new Date(Date.now() + data.expires_in * 1000);

  const fresh = { accessToken: data.access_token, refreshToken: data.refresh_token, expiresAt };
  // If the account was connected again in the meantime, that newer token wins.
  const saved = await prisma.meliToken.updateMany({ where: { id: 1, refreshToken: token.refreshToken }, data: fresh });
  if (saved.count) return { ...token, ...fresh };
  const other = await renewedElsewhere(token.refreshToken, 1);
  if (!other) throw new Error('Conecta la cuenta de Mercado Libre.');
  return other;
}

// ─── Get a valid access token (refreshes automatically if needed) ─────────────
export async function getValidToken(): Promise<string> {
  const token = await prisma.meliToken.findUnique({ where: { id: 1 } });
  if (!token) throw new Error('Conecta la cuenta de Mercado Libre.');

  const needsRefresh = token.expiresAt.getTime() - Date.now() < REFRESH_BUFFER_MS;
  if (needsRefresh) {
    const refreshed = await renew(token);
    return refreshed.accessToken;
  }

  return token.accessToken;
}

// ─── Disconnect (delete token from DB) ───────────────────────────────────────
export async function disconnectMeli(): Promise<void> {
  await prisma.meliToken.deleteMany({ where: { id: 1 } });
}

// ─── Check if MeLi is connected ──────────────────────────────────────────────
export async function getMeliConnectionStatus(): Promise<{
  connected: boolean;
  nickname?: string;
  expiresAt?: Date;
}> {
  const token = await prisma.meliToken.findUnique({ where: { id: 1 } });
  if (!token) return { connected: false };

  // If token is still valid, return immediately
  if (token.expiresAt.getTime() - Date.now() >= REFRESH_BUFFER_MS) {
    return { connected: true, nickname: token.nickname ?? undefined, expiresAt: token.expiresAt };
  }

  // Token is expired or near expiry — try to silently refresh
  try {
    const refreshed = await renew(token);
    return { connected: true, nickname: token.nickname ?? undefined, expiresAt: refreshed.expiresAt };
  } catch {
    // Network errors and concurrent refreshes must not disconnect the seller.
    return { connected: false };
  }
}
