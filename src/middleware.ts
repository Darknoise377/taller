// middleware.ts
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  verifyAdminToken,
  verifyCustomerToken,
  type AdminTokenPayload,
} from "./lib/auth/jwt";
import { COOKIE_NAME, CUSTOMER_COOKIE_NAME } from "./config/admin";
import { hasRole, screenFor } from "./config/adminMenu";
import type { AdminRole } from "./types/auth";
import { auditSecurityEventEdge as auditSecurityEvent } from "./lib/security/audit-edge";
import { validateCsrfToken, CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from "./lib/csrf";

type AccessRule = {
  pathPrefix: string;
  methods?: string[];
  requiredRole: AdminRole;
};

// The pages take their role from the menu (config/adminMenu). These are the services behind them.
const accessRules: AccessRule[] = [
  // SUPERADMIN only
  { pathPrefix: "/api/admin/security-audit", requiredRole: "SUPERADMIN" },
  { pathPrefix: "/api/users", requiredRole: "SUPERADMIN" },
  { pathPrefix: "/api/codes", methods: ["POST", "PUT", "DELETE"], requiredRole: "SUPERADMIN" },
  { pathPrefix: "/api/orders/", methods: ["DELETE"], requiredRole: "SUPERADMIN" },
  // ADMIN only
  { pathPrefix: "/api/admin/statistics", requiredRole: "ADMIN" },
  { pathPrefix: "/api/admin/chat-analytics", requiredRole: "ADMIN" },
  { pathPrefix: "/api/admin/combos", requiredRole: "ADMIN" },
  { pathPrefix: "/api/admin/flash-sales", requiredRole: "ADMIN" },
  { pathPrefix: "/api/admin/store-settings", requiredRole: "ADMIN" },
  { pathPrefix: "/api/admin/meli/", requiredRole: "ADMIN" },
  { pathPrefix: "/api/meli/", requiredRole: "ADMIN" },
  { pathPrefix: "/api/meta/", requiredRole: "ADMIN" },
  // ADMIN only (write)
  { pathPrefix: "/api/orders", methods: ["PATCH"], requiredRole: "ADMIN" },
  { pathPrefix: "/api/products", methods: ["POST", "PUT", "DELETE"], requiredRole: "ADMIN" },
  { pathPrefix: "/api/upload", methods: ["POST"], requiredRole: "ADMIN" },
  // VENDEDOR and above (read-only)
  { pathPrefix: "/api/orders", methods: ["GET"], requiredRole: "VENDEDOR" },
  { pathPrefix: "/api/codes", methods: ["GET"], requiredRole: "VENDEDOR" },
];

/** Whoever reads it is a person in front of the store or the panel. */
const NOT_FROM_HERE = "No pudimos comprobar que la petición sale de esta página. Actualízala e intenta otra vez.";

function requiredRoleForRequest(pathname: string, method: string): AdminRole | null {
  const matchedRule = accessRules.find((rule) => {
    if (!pathname.startsWith(rule.pathPrefix)) return false;
    if (!rule.methods) return true;
    return rule.methods.includes(method);
  });

  return matchedRule?.requiredRole ?? null;
}

function hasRequiredRole(role: AdminRole, requiredRole: AdminRole | null): boolean {
  return !requiredRole || hasRole(role, requiredRole);
}

/** The screen of the panel where the person pressed the link. */
function screenBefore(req: NextRequest): string | undefined {
  try {
    const from = new URL(req.headers.get("referer") ?? "");
    return from.host === req.headers.get("host") && from.pathname.startsWith("/admin") ? from.pathname + from.search : undefined;
  } catch {
    return undefined;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const requestIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const userAgent = req.headers.get("user-agent") ?? "unknown";

  // ────────────────────────────────────────────────────────────────────────
  // � CSRF validation for customer-facing mutation APIs
  // Applies to: /api/auth/* (except login) and /api/cuenta/*
  // Uses double-submit cookie pattern: cookie value must match x-csrf-token header.
  // ────────────────────────────────────────────────────────────────────────
  const isCustomerMutation =
    ["POST", "PUT", "PATCH", "DELETE"].includes(req.method) &&
    (
      (pathname.startsWith("/api/auth/") && pathname !== "/api/auth/login") ||
      pathname.startsWith("/api/cuenta/") ||
      pathname === "/api/chat"
    );

  if (isCustomerMutation) {
    const origin = req.headers.get("origin");
    const host = req.headers.get("host");
    // Allow same-origin requests without CSRF token (origin check is sufficient)
    const isSameOrigin = origin && host && (() => {
      try { return new URL(origin).host === host; } catch { return false; }
    })();

    if (!isSameOrigin) {
      const cookieToken = req.cookies.get(CSRF_COOKIE_NAME)?.value;
      const headerToken = req.headers.get(CSRF_HEADER_NAME);
      if (!validateCsrfToken(cookieToken, headerToken)) {
        return new NextResponse(JSON.stringify({ error: NOT_FROM_HERE }), {
          status: 403,
          headers: { "content-type": "application/json" },
        });
      }
    }
  }

  // ────────────────────────────────────────────────────────────────────────
  // �🟦 Customer routes (/cuenta)
  // ────────────────────────────────────────────────────────────────────────
  if (pathname.startsWith("/cuenta")) {
    const customerToken = req.cookies.get(CUSTOMER_COOKIE_NAME)?.value;
    let isCustomerAuth = false;

    if (customerToken) {
      try {
        await verifyCustomerToken(customerToken);
        isCustomerAuth = true;
      } catch {
        isCustomerAuth = false;
      }
    }

    const isPublicCustomerPage =
      pathname === "/cuenta/login" ||
      pathname === "/cuenta/registro" ||
      pathname === "/cuenta/forgot-password" ||
      pathname === "/cuenta/reset-password";

    if (isCustomerAuth && isPublicCustomerPage) {
      return NextResponse.redirect(new URL("/cuenta/pedidos", req.url));
    }
    if (!isCustomerAuth && !isPublicCustomerPage) {
      return NextResponse.redirect(
        new URL(`/cuenta/login?next=${encodeURIComponent(pathname)}`, req.url),
      );
    }

    return NextResponse.next();
  }

  // ────────────────────────────────────────────────────────────────────────
  // 🟥 Admin routes
  // ────────────────────────────────────────────────────────────────────────
  const token = req.cookies.get(COOKIE_NAME)?.value;

  let payload: AdminTokenPayload | null = null;
  let shouldClearCookie = false;

  if (token) {
    try {
      payload = await verifyAdminToken(token);
    } catch {
      payload = null;
      shouldClearCookie = true;
      console.warn("❌ Token inválido o expirado");
    }
  }

  const isAdmin = !!payload;
  const loginFor = (asked?: string) => {
    const login = new URL("/admin/login", req.url);
    if (asked && asked !== "/admin") login.searchParams.set("volver", asked);
    return NextResponse.redirect(login);
  };
  // A link of the panel (connect, a label, a file) that a person opened: they need a page, not the answer for a screen.
  const opened = req.method === "GET" && req.headers.get("sec-fetch-mode") === "navigate";

  // 2️⃣ Panel de administración
  const isAdminRoute = pathname.startsWith("/admin");
  if (isAdminRoute) {
    if (isAdmin && pathname === "/admin/login")
      return NextResponse.redirect(new URL("/admin", req.url));
    if (!isAdmin && pathname !== "/admin/login") return loginFor(pathname + req.nextUrl.search);

    // Role-based page protection
    if (isAdmin && payload && pathname !== "/admin/login") {
      if (!hasRequiredRole(payload.role, screenFor(pathname)?.role ?? null)) {
        return NextResponse.redirect(new URL("/admin?forbidden=1", req.url));
      }
    }
  }

  // 3️⃣ APIs protegidas
  const isCodesValidate = pathname === "/api/codes/validate" && req.method === "GET";
  const isPublicOrdersCreate = pathname === "/api/orders" && req.method === "POST";
  const isPublicOrderStatus = pathname.startsWith("/api/orders/status/") && req.method === "GET";
  const isPublicProductsRead = pathname.startsWith("/api/products") && req.method === "GET";

  const isProtectedApi = (
    pathname.startsWith("/api/admin/") ||
    pathname.startsWith("/api/meli/") ||
    pathname.startsWith("/api/meta/") ||
    pathname.startsWith("/api/codes") ||
    pathname.startsWith("/api/orders") ||
    pathname.startsWith("/api/users") ||
    pathname.startsWith("/api/products") ||
    pathname.startsWith("/api/upload")
  ) && !(
    pathname === "/api/admin/login" ||
    // They redirect instead of answering, and check the administrator themselves.
    pathname === "/api/meli/callback" ||
    pathname === "/api/meta/oauth/callback" ||
    isPublicOrdersCreate ||
    isPublicOrderStatus ||
    isCodesValidate ||
    isPublicProductsRead
  );

  // Mitigación CSRF
  if (isProtectedApi && ["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    const origin = req.headers.get("origin");
    const host = req.headers.get("host");

    if (!origin || !host) {
      const hasCustomHeader = req.headers.get("x-requested-with") === "XMLHttpRequest";
      if (!hasCustomHeader) {
        return new NextResponse(JSON.stringify({ error: NOT_FROM_HERE }), {
          status: 403,
          headers: { "content-type": "application/json" },
        });
      }
    } else {
      try {
        const originHost = new URL(origin).host;
        if (originHost !== host) {
          return new NextResponse(JSON.stringify({ error: NOT_FROM_HERE }), {
            status: 403,
            headers: { "content-type": "application/json" },
          });
        }
      } catch {
        return new NextResponse(JSON.stringify({ error: NOT_FROM_HERE }), {
          status: 403,
          headers: { "content-type": "application/json" },
        });
      }
    }
  }

  if (isProtectedApi && !isAdmin) {
    auditSecurityEvent({
      action: "ACCESS_DENIED",
      path: pathname,
      method: req.method,
      reason: "Unauthenticated request to protected API",
      ip: requestIp,
      userAgent,
    });

    const res = opened ? loginFor(screenBefore(req)) : new NextResponse(JSON.stringify({ error: "Tu sesión terminó. Vuelve a entrar al panel." }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });

    if (shouldClearCookie) {
      res.cookies.set(COOKIE_NAME, "", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        maxAge: 0,
      });
    }

    return res;
  }

  if (isProtectedApi && payload) {
    const requiredRole = requiredRoleForRequest(pathname, req.method);
    if (!hasRequiredRole(payload.role, requiredRole)) {
      auditSecurityEvent({
        action: "ACCESS_DENIED",
        path: pathname,
        method: req.method,
        actorId: payload.uid,
        actorEmail: payload.sub,
        actorRole: payload.role,
        reason: `Required role: ${requiredRole}`,
        ip: requestIp,
        userAgent,
      });
      if (opened) return NextResponse.redirect(new URL("/admin?forbidden=1", req.url));
      return new NextResponse(JSON.stringify({ error: "Tu usuario no puede hacer esto. Pídeselo a un administrador." }), {
        status: 403,
        headers: { "content-type": "application/json" },
      });
    }
  }

  if (isProtectedApi && payload && ["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) {
    auditSecurityEvent({
      action: "SENSITIVE_ACTION",
      path: pathname,
      method: req.method,
      actorId: payload.uid,
      actorEmail: payload.sub,
      actorRole: payload.role,
      ip: requestIp,
      userAgent,
    });
  }

  // 4️⃣ Continuar
  const response = NextResponse.next();
  response.headers.set("Cache-Control", "no-store");

  // The session is renewed by /api/admin/me, which asks for the account first.
  if (shouldClearCookie) {
    response.cookies.set(COOKIE_NAME, "", {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
  }

  return response;
}

export const config = {
  matcher: [
    "/admin/:path*",
    "/cuenta/:path*",
    "/api/admin/:path*",
    "/api/meli/:path*",
    "/api/meta/:path*",
    "/api/auth/:path*",
    "/api/cuenta/:path*",
    "/api/orders/:path*",
    "/api/orders",
    "/api/codes/:path*",
    "/api/codes",
    "/api/products/:path*",
    "/api/products",
    "/api/upload/:path*",
    "/api/upload",
    "/api/users/:path*",
    "/api/users",
    "/api/chat",
  ],
};

