"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { CHAT_FRAME } from "@/components/chat/frame";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import HelpMenu from "@/components/HelpMenu";
import { isCheckoutPath } from "@/utils/routeUtils";

// The conversation brings the AI library with it, so it is downloaded the first time somebody opens the chat.
const ChatPanel = dynamic(() => import("@/components/chat/ChatPanel"), { ssr: false, loading: () => <ChatNotice>Abriendo el asesor…</ChatNotice> });

function ChatNotice({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className={CHAT_FRAME}>
      <p className="px-4 py-6 text-center text-sm text-slate-600 dark:text-slate-300">{children}</p>
    </div>
  );
}

/** The ways to ask for help, and the adviser once somebody chooses it. */
export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const paying = isCheckoutPath(usePathname());

  useEffect(() => {
    const show = () => { setUsed(true); setOpen(true); };
    window.addEventListener('open-ai-chat', show);
    return () => window.removeEventListener('open-ai-chat', show);
  }, []);
  const close = useCallback(() => setOpen(false), []);

  // The panel stays mounted while it is closed, so an answer in progress is not lost.
  return (
    <>
      {!paying && !open && <HelpMenu />}
      {used && (
        <ErrorBoundary fallback={open && !paying ? <ChatNotice>No se pudo abrir el asesor. Recarga la página o escríbenos por WhatsApp.</ChatNotice> : <></>}>
          <ChatPanel open={open && !paying} onClose={close} />
        </ErrorBoundary>
      )}
    </>
  );
}
