"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import type { StorefrontData } from "./StorefrontShell";

const StorefrontShell = dynamic(() => import("./StorefrontShell"));

export default function RouteShell({ children, ...store }: { children: React.ReactNode } & StorefrontData) {
  const pathname = usePathname();
  if (pathname === "/admin" || pathname?.startsWith("/admin/")) {
    return <ErrorBoundary>{children}</ErrorBoundary>;
  }
  return <StorefrontShell {...store}>{children}</StorefrontShell>;
}
