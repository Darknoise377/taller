"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import type { ShippingConfig } from "@/config/shippingRates";

const StorefrontShell = dynamic(() => import("./StorefrontShell"));

export default function RouteShell({ children, shipping, today }: { children: React.ReactNode; shipping: ShippingConfig; today: string }) {
  const pathname = usePathname();
  if (pathname === "/admin" || pathname?.startsWith("/admin/")) {
    return <ErrorBoundary>{children}</ErrorBoundary>;
  }
  return <StorefrontShell shipping={shipping} today={today}>{children}</StorefrontShell>;
}
