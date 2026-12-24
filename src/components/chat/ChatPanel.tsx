"use client";

import { useRef, useEffect, useState, useCallback } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import type { UIMessage } from "ai";
import { BotIcon, CloseIcon } from "@/components/chat/icons";
import { CSRF_COOKIE_NAME, CSRF_HEADER_NAME } from "@/lib/csrf";
import { CHAT_FRAME } from "@/components/chat/frame";
import { clearChatHistory, loadChatHistory, saveChatHistory } from "@/lib/chatHistory";

function readCsrfCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie
    .split("; ")
    .find((row) => row.startsWith(`${CSRF_COOKIE_NAME}=`));
  return match ? (match.split("=")[1] ?? null) : null;
}

async function getCsrfHeaderValue(): Promise<string | null> {
  let token = readCsrfCookie();
  if (!token) {
    try {
      const res = await fetch("/api/csrf");
      const data = (await res.json()) as { csrfToken?: string };
      token = data.csrfToken ?? null;
    } catch {
      return null;
    }
  }
  return token;
}

function SendIcon() {
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path d="M22 2 11 13M22 2 15 22l-4-9-9-4 20-7Z" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function SpinnerIcon() {
  return (
    <svg className="w-4 h-4 animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
      <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" strokeLinecap="round" />
    </svg>
  );
}

// ──────────────────────────────────────────────
// Renders text with clickable URLs, WhatsApp numbers and **bold** markdown
// ──────────────────────────────────────────────
function MessageText({ text }: { text: string }) {
  // Matches: https URLs  OR  Colombian phone numbers like "301 527 1104", "3015271104", "+57 301..."
  const TOKEN_RE = /(https?:\/\/[^\s)>\]]+|(?:\+57[\s-]?)?3\d{2}[\s-]?\d{3}[\s-]?\d{4})/g;

  const renderBold = (segment: string, key: string) => {
    const parts = segment.split(/(\*\*[^*]+\*\*)/g);
    return parts.map((part, i) => {
      if (part.startsWith("**") && part.endsWith("**")) {
        return <strong key={`${key}-b${i}`}>{part.slice(2, -2)}</strong>;
      }
      return <span key={`${key}-s${i}`}>{part}</span>;
    });
  };

  const segments = text.split(TOKEN_RE);
  return (
    <span className="whitespace-pre-wrap break-words">
      {segments.map((seg, i) => {
        if (!seg) return null;
        // HTTPS URL
        if (/^https?:\/\//.test(seg)) {
          return (
            <a
              key={i}
              href={seg}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:opacity-80 break-all"
            >
              {seg}
            </a>
          );
        }
        // Phone number → WhatsApp link
        if (/^(\+57[\s-]?)?3\d{2}[\s-]?\d{3}[\s-]?\d{4}$/.test(seg)) {
          const digits = seg.replace(/\D/g, '');
          const wa = digits.startsWith('57') ? digits : `57${digits}`;
          return (
            <a
              key={i}
              href={`https://wa.me/${wa}`}
              target="_blank"
              rel="noopener noreferrer"
              className="underline underline-offset-2 hover:opacity-80"
            >
              {seg}
            </a>
          );
        }
        return <span key={i}>{renderBold(seg, String(i))}</span>;
      })}
    </span>
  );
}


const SUGGESTIONS = [
  "¿Qué filtros de aceite tienen?",
  "Necesito frenos para Pulsar NS200",
  "¿Cuánto cuesta un kit de arrastre?",
  "Quiero hacer un pedido",
];

interface ChatPanelProps {
  open: boolean;
  onClose: () => void;
  onAnswer: () => void;
  onHistoryChange: (hasHistory: boolean) => void;
}

/** Conversation window. It stays mounted while closed, so an answer in progress is not lost. */
export default function ChatPanel({ open, onClose, onAnswer, onHistoryChange }: ChatPanelProps) {
  const [input, setInput] = useState("");
  const [initialMessages] = useState<UIMessage[]>(loadChatHistory);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const { messages, sendMessage, stop, status, setMessages } = useChat({
    transport: new DefaultChatTransport({
      api: "/api/chat",
      headers: async (): Promise<Record<string, string>> => {
        const token = await getCsrfHeaderValue();
        if (!token) return {};
        return { [CSRF_HEADER_NAME]: token };
      },
    }),
    messages: initialMessages,
    onFinish: onAnswer,
    onError: (err: Error) => {
      console.error("[ChatPanel] error:", err);
    },
  });

  // Persist messages to localStorage whenever they change
  useEffect(() => {
    if (messages.length > 0) saveChatHistory(messages);
    onHistoryChange(messages.length > 0);
  }, [messages, onHistoryChange]);

  // Clear chat helper (exposed via a "Nueva conversación" button)
  const clearChat = useCallback(() => {
    clearChatHistory();
    setMessages([]);
  }, [setMessages]);

  const isLoading = status === "streaming" || status === "submitted";

  // Auto-scroll to bottom when messages change
  useEffect(() => {
    if (open) bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [open, messages, isLoading]);

  // Ready to type when it opens. On a phone the keyboard would cover the conversation before anyone asks for it.
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => (window.matchMedia("(pointer: coarse)").matches ? panelRef : inputRef).current?.focus(), 100);
    return () => clearTimeout(timer);
  }, [open]);

  if (!open) return null;
  const isEmpty = messages.length === 0;

  return (
    <div ref={panelRef} role="dialog" aria-label="Mecha, asesor virtual" tabIndex={-1} className={`${CHAT_FRAME} outline-none`}>
      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3 bg-[#0A2A66] text-white flex-shrink-0">
        <div className="w-9 h-9 rounded-full bg-white/15 flex items-center justify-center flex-shrink-0">
          <BotIcon className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-semibold leading-tight">Mecha · Asesor A&R</p>
          <p className="text-xs text-blue-200 leading-tight">Repuestos y accesorios para moto</p>
        </div>
        {messages.length > 0 && (
          <button
            onClick={clearChat}
            title="Nueva conversación"
            aria-label="Nueva conversación"
            className="size-10 md:size-7 flex items-center justify-center rounded-full hover:bg-white/20 transition-colors flex-shrink-0 text-blue-200 hover:text-white text-xs font-bold"
          >
            ↺
          </button>
        )}
        <button
          onClick={onClose}
          aria-label="Cerrar chat"
          className="size-10 md:size-7 flex items-center justify-center rounded-full hover:bg-white/20 transition-colors flex-shrink-0"
        >
          <CloseIcon />
        </button>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-0">
        {isEmpty ? (
          <div className="space-y-3">
            {/* Welcome */}
            <div className="flex gap-2">
              <div className="w-7 h-7 rounded-full bg-[#0A2A66]/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                <BotIcon className="w-4 h-4 text-[#0A2A66]" />
              </div>
              <div className="bg-slate-100 dark:bg-slate-800 rounded-2xl rounded-tl-sm px-3 py-2 text-sm text-slate-700 dark:text-slate-200 max-w-[85%]">
                ¡Hola! Soy <strong>Mecha</strong>, el asesor de <strong>Motoservicio A&R</strong>. Cuéntame qué necesitas para tu moto y te ayudo a encontrarlo. 🏍️
              </div>
            </div>

            {/* Suggestions */}
            <div className="flex flex-wrap gap-2 pl-9">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    setInput(s);
                    inputRef.current?.focus();
                  }}
                  className="text-xs px-3 py-2.5 md:py-1.5 rounded-full border border-[#0A2A66]/30 text-[#0A2A66] dark:text-blue-300 dark:border-blue-700 hover:bg-[#0A2A66]/5 dark:hover:bg-blue-900/30 transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg: UIMessage) => {
            const isUser = msg.role === "user";
            // v6 UIMessage: content comes from parts (type: 'text')
            type TextPart = { type: string; text?: string };
            const rawMsg = msg as unknown as Record<string, unknown>;
            const textContent = Array.isArray(msg.parts)
              ? (msg.parts as TextPart[])
                  .filter((p) => p.type === "text")
                  .map((p) => p.text ?? "")
                  .join("")
              : typeof rawMsg.content === "string"
              ? rawMsg.content
              : typeof rawMsg.text === "string"
              ? rawMsg.text
              : "";

            if (!textContent && !isUser) return null;

            return (
              <div
                key={msg.id}
                className={`flex gap-2 ${isUser ? "flex-row-reverse" : "flex-row"}`}
              >
                {!isUser && (
                  <div className="w-7 h-7 rounded-full bg-[#0A2A66]/10 flex items-center justify-center flex-shrink-0 mt-0.5">
                    <BotIcon className="w-4 h-4 text-[#0A2A66]" />
                  </div>
                )}
                <div
                  className={`rounded-2xl px-3 py-2 text-sm max-w-[85%] leading-relaxed ${
                    isUser
                      ? "bg-[#0A2A66] text-white rounded-tr-sm"
                      : "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded-tl-sm"
                  }`}
                >
                  <MessageText text={textContent} />
                </div>
              </div>
            );
          })
        )}

        {/* Typing indicator */}
        {isLoading && (
          <div className="flex gap-2">
            <div className="w-7 h-7 rounded-full bg-[#0A2A66]/10 flex items-center justify-center flex-shrink-0">
              <BotIcon className="w-4 h-4 text-[#0A2A66]" />
            </div>
            <div className="bg-slate-100 dark:bg-slate-800 rounded-2xl rounded-tl-sm px-3 py-2">
              <div className="flex gap-1 items-center h-4">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce"
                    style={{ animationDelay: `${i * 0.15}s` }}
                  />
                ))}
              </div>
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const text = input.trim();
          if (!text || isLoading) return;
          sendMessage({ text });
          setInput("");
        }}
        className="flex items-center gap-2 px-3 py-2.5 border-t border-slate-200 dark:border-slate-700 flex-shrink-0"
      >
        <input
          ref={inputRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Escribe tu pregunta..."
          disabled={isLoading}
          maxLength={500}
          className="min-w-0 flex-1 text-base md:text-sm bg-slate-100 dark:bg-slate-800 rounded-full px-4 py-2 outline-none focus:ring-2 focus:ring-[#0A2A66]/40 text-slate-800 dark:text-slate-100 placeholder:text-slate-400 disabled:opacity-60"
        />
        {isLoading ? (
          <button
            type="button"
            onClick={stop}
            aria-label="Detener respuesta"
            className="size-11 md:size-9 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-slate-500 hover:bg-red-100 hover:text-red-500 transition-colors flex-shrink-0"
          >
            <SpinnerIcon />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!input.trim()}
            aria-label="Enviar mensaje"
            className="size-11 md:size-9 rounded-full bg-[#0A2A66] flex items-center justify-center text-white hover:bg-[#0d3580] transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex-shrink-0"
          >
            <SendIcon />
          </button>
        )}
      </form>

      {/* Footer note */}
      <p className="text-center text-[10px] text-slate-400 dark:text-slate-600 pb-2 flex-shrink-0">
        Respuestas generadas por IA · Verifica disponibilidad antes de comprar
      </p>
    </div>
  );
}
