"use client";
import { useStoreSeason } from "./SeasonalGlobalTheme";
import { useState, useEffect } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { usePathname } from "next/navigation";
import { isCheckoutPath } from "@/utils/routeUtils";

const BASE_MESSAGES = [
  "🚚 Envíos a todo Colombia · Despacho el mismo día hábil",
  "🔒 Pago 100% seguro · Wompi · Transferencia",
  "⭐ 10+ años de experiencia · Repuestos originales y genéricos",
  "📦 Pedidos antes de las 3:00 PM salen el mismo día",
];

const NAVIDAD_MESSAGES = [
  "Navidad sobre ruedas · Combos para regalar",
  "Encuentra repuestos por marca y modelo de moto",
  "Agenda el mantenimiento de tu moto en La Ceja",
];

export default function AnnouncementBar() {
  const [visible, setVisible] = useState(true);
  const [current, setCurrent] = useState(0);
  const { isNavidad } = useStoreSeason();
  const pathname = usePathname();


  const messages = isNavidad ? NAVIDAD_MESSAGES : BASE_MESSAGES;

  const hidden = !visible || isCheckoutPath(pathname) || pathname?.startsWith("/admin");
  useEffect(() => {
    if (hidden) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setCurrent(index => (index + 1) % messages.length);
    }, 5500);
    return () => window.clearInterval(timer);
  }, [hidden, messages.length]);

  if (hidden) {
    return null;
  }

  return (
    <div
      className={`store-announcement relative text-xs font-semibold py-2.5 px-10 text-center select-none z-50 transition-colors duration-300 ${
        isNavidad
          ? "bg-gradient-to-r from-[#07122E] via-[#173D32] to-[#07122E] text-[#F5F1E8] border-b border-[#D6B46A]/35 shadow-sm"
          : "bg-[#07122E] text-white/90 border-b border-white/10"
      }`}
    >
      <div className="grid place-items-center">
        {messages.map((message, i) => (
          <span key={message} aria-hidden={i !== current % messages.length}
            className={`col-start-1 row-start-1 transition-opacity duration-300 ${i === current % messages.length ? "opacity-100" : "opacity-0"}`}>
            {message}
          </span>
        ))}
      </div>
      <button
        onClick={() => setVisible(false)}
        className="absolute right-2 top-1/2 -translate-y-1/2 opacity-70 hover:opacity-100 transition-opacity min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full"
        aria-label="Cerrar anuncio"
      >
        <XMarkIcon className="w-4 h-4 text-white/90" />
      </button>
    </div>
  );
}
