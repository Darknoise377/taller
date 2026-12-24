/**
 * The address as the visitor sees it. Vercel regenerates the home page as "/index", and React keeps the
 * classes the server wrote: anything drawn on the server that compares with "/" has to go through here.
 */
export function visiblePath(pathname: string | null): string | null {
  return pathname === "/index" ? "/" : pathname;
}

export function isCheckoutPath(pathname?: string | null): boolean {
  if (!pathname) return false;
  return pathname === "/checkout" || pathname.startsWith("/checkout/");
}
