"use client";

import { useEffect, useRef } from "react";

export default function HolidayLights() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const lights = ref.current;
    if (!lights || !("IntersectionObserver" in window)) return;
    let visible = false;
    const sync = () => { lights.dataset.lit = String(visible && !document.hidden); };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    observer.observe(lights);
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  return <span ref={ref} className="holiday-lighting holiday-on" aria-hidden="true" />;
}
