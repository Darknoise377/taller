"use client";

import dynamic from "next/dynamic";
import { useSyncExternalStore } from "react";

const FloatingButtons = dynamic(() => import("@/components/FloatingButtons"), { ssr: false });
const ChatWidget = dynamic(() => import("@/components/ChatWidget"), { ssr: false });
const FloatingCombos = dynamic(() => import("@/components/FloatingCombos"), { ssr: false });

const DESKTOP = "(min-width: 768px)";
function onDesktopChange(notify: () => void) {
  const media = window.matchMedia(DESKTOP);
  media.addEventListener("change", notify);
  return () => media.removeEventListener("change", notify);
}

export default function ClientOnlyWidgets() {
  // The combos button only exists on wide screens, so phones do not download it.
  const desktop = useSyncExternalStore(onDesktopChange, () => window.matchMedia(DESKTOP).matches, () => false);
  return (
    <>
      <FloatingButtons />
      <ChatWidget />
      {desktop && <FloatingCombos />}
    </>
  );
}
