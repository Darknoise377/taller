import type { NextRequest } from 'next/server';
import { COOKIE_NAME } from '@/config/admin';
import { rateLimit } from '@/lib/rateLimit';

// «CUBOT» is a brand of phones.
const ROBOTS = /(?<!cu)bot|crawl|spider|slurp|preview|externalhit|facebookcatalog|headless|lighthouse|curl|python|^$/i;

/** Robots read the store too, and so does whoever runs it: neither of them is a visit. */
export async function isVisitor(req: NextRequest) {
  return !req.cookies.has(COOKIE_NAME) && !ROBOTS.test(req.headers.get('user-agent') ?? '')
    && (await rateLimit(req, { keyPrefix: 'visits', windowMs: 60_000, max: 120, relaxed: true })).ok;
}
