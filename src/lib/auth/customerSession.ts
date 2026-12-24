import { CUSTOMER_COOKIE_NAME } from '@/config/admin';
import { verifyCustomerToken, type CustomerTokenPayload } from '@/lib/auth/jwt';
import { getCookieValue } from '@/lib/security/auditDb';

/**
 * The customer whose session comes with the request, or null.
 * Registering does not prove who owns the email: decide what a customer may see by `uid`, never by `sub`.
 */
export async function getCustomerFromCookie(req: Request): Promise<CustomerTokenPayload | null> {
  try {
    const token = getCookieValue(req.headers.get('cookie'), CUSTOMER_COOKIE_NAME);
    return token ? await verifyCustomerToken(token) : null;
  } catch {
    return null;
  }
}
