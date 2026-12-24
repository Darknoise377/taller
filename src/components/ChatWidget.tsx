"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { BotIcon, CloseIcon } from "@/components/chat/icons";
import { CHAT_FRAME, CHAT_FRAME_SIZE } from "@/components/chat/frame";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { loadChatHistory } from "@/lib/chatHistory";

// The conversation brings the AI library with it, so it is downloaded the first time somebody opens the chat.
const loadPanel = () => import("@/components/chat/ChatPanel");
const ChatPanel = dynamic(loadPanel, { ssr: false, loading: () => <ChatNotice>Abriendo el asesor…</ChatNotice> });

function ChatNotice({ children }: { children: React.ReactNode }) {
  return (
    <div role="status" className={CHAT_FRAME} style={CHAT_FRAME_SIZE}>
      <p className="px-4 py-6 text-center text-sm text-slate-600 dark:text-slate-300">{children}</p>
    </div>
  );
}

export default function ChatWidget() {
  const [open, setOpen] = useState(false);
  const [used, setUsed] = useState(false);
  const [hasHistory, setHasHistory] = useState(() => loadChatHistory().length > 0);
  const [hasNewMessage, setHasNewMessage] = useState(false);
  const [showLabel, setShowLabel] = useState(false);
  const openRef = useRef(false);
  const pathname = usePathname();

  useEffect(() => {
    const handleOpen = () => setOpen(true);
    const handleToggle = () => setOpen((v) => !v);
    window.addEventListener('open-ai-chat', handleOpen);
    window.addEventListener('toggle-ai-chat', handleToggle);
    return () => {
      window.removeEventListener('open-ai-chat', handleOpen);
      window.removeEventListener('toggle-ai-chat', handleToggle);
    };
  }, []);

  useEffect(() => {
    openRef.current = open;
    window.dispatchEvent(new CustomEvent('ai-chat-change', { detail: { open } }));
    if (!open) return;
    setUsed(true);
    setHasNewMessage(false);
    setShowLabel(false);
  }, [open]);

  // Show tooltip bubble after 3s if chat has never been opened
  useEffect(() => {
    if (used || hasHistory) return;
    const timer = setTimeout(() => setShowLabel(true), 3000);
    return () => clearTimeout(timer);
  }, [used, hasHistory]);

  const close = useCallback(() => setOpen(false), []);
  const handleAnswer = useCallback(() => { if (!openRef.current) setHasNewMessage(true); }, []);

  // Hide on admin and checkout. The panel stays mounted so an answer in progress is not lost.
  const hidden = pathname?.startsWith("/admin") || pathname?.startsWith("/checkout");

  return (
    <>
      {/* ── Floating button (desktop). On phones the panel opens with the open-ai-chat event ── */}
      {!hidden && <div className="hidden md:flex fixed md:bottom-6 left-6 z-40 flex-col items-start gap-2">
        {/* Tooltip bubble */}
        {showLabel && !open && (
          <div
            className="pop-in relative w-56 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-2xl px-4 py-3 shadow-xl"
          >
            {/* Puntero izquierdo hacia el botón */}
            <span className="absolute -bottom-2 left-5 w-3 h-3 bg-white dark:bg-slate-800 border-b border-l border-slate-200 dark:border-slate-700 rotate-[-45deg]" />

            <button
              type="button"
              onClick={() => setShowLabel(false)}
              aria-label="Cerrar sugerencia"
              className="absolute top-2 right-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-base leading-none transition-colors"
            >
              ×
            </button>
            <p className="font-semibold text-slate-800 dark:text-slate-100 text-sm pr-4">
              🤖 ¡Hola! Soy <span className="text-[#2E5FA7] dark:text-blue-400">Mecha</span>
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
              Tu asesor virtual de repuestos. ¿En qué te puedo ayudar?
            </p>
          </div>
        )}

        {/* Button with pulsing ring when no history */}
        <div className="relative">
          {!hasHistory && !open && (
            <span className="absolute inset-0 rounded-full animate-ping bg-[#0A2A66]/25 pointer-events-none" />
          )}
          <button
            type="button"
            onPointerEnter={loadPanel}
            onFocus={loadPanel}
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? "Cerrar asistente IA" : "Abrir asistente IA"}
            className="relative w-14 h-14 rounded-full bg-gradient-to-br from-[#0A2A66] to-[#2E5FA7] shadow-lg shadow-[#0A2A66]/30 flex items-center justify-center hover:scale-110 hover:shadow-xl hover:shadow-[#0A2A66]/40 transition-all duration-300 text-white"
          >
            {open ? <CloseIcon /> : <BotIcon className="w-7 h-7" />}

            {/* Notification dot */}
            {hasNewMessage && !open && (
              <span className="absolute top-0.5 right-0.5 w-3 h-3 bg-red-500 rounded-full border-2 border-white animate-bounce" />
            )}

            {/* IA badge */}
            {!open && (
              <span className="absolute -bottom-1 -right-1 text-[9px] font-black bg-white text-[#0A2A66] rounded-full w-5 h-5 flex items-center justify-center shadow border border-[#0A2A66]/20 leading-none">
                IA
              </span>
            )}
          </button>
        </div>
      </div>}

      {used && (
        <ErrorBoundary fallback={open && !hidden ? <ChatNotice>No se pudo abrir el asesor. Recarga la página o escríbenos por WhatsApp.</ChatNotice> : <></>}>
          <ChatPanel open={open && !hidden} onClose={close} onAnswer={handleAnswer} onHistoryChange={setHasHistory} />
        </ErrorBoundary>
      )}
    </>
  );
}
