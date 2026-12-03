"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { ErrorBoundary } from "@/components/ErrorBoundary";

const StorefrontShell = dynamic(() => import("./StorefrontShell"));

export default function RouteShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return <ErrorBoundary>{children}</ErrorBoundary>;
  }
  return <StorefrontShell>{children}</StorefrontShell>;
}
