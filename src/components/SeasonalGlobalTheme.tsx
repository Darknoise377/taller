"use client";

import { loadPublicStoreSettings } from '@/lib/store/publicSettings';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  DEFAULT_SEASONAL_CAMPAIGN,
  campaignInSeason,
  type SeasonalCampaignConfig,
  type SeasonalThemeKey,
  type SeasonalVisualIntensity,
} from "@/config/shippingRates";

const SeasonContext = createContext({ isNavidad: true, canToggleChristmas: true, active: true });
export const useStoreSeason = () => useContext(SeasonContext);

export default function SeasonalGlobalTheme({ children }: { children: ReactNode }) {
  const [today, setToday] = useState("");
  useEffect(() => {
    let timer: number;
    const update = () => {
      const now = Date.now();
      const day = new Date(now - 5 * 3600000).toISOString().slice(0, 10);
      setToday(day);
      window.clearTimeout(timer);
      timer = window.setTimeout(update, Date.parse(day + "T05:00:00Z") + 86400000 - now + 50);
    };
    update();
    document.addEventListener("visibilitychange", update);
    return () => { window.clearTimeout(timer); document.removeEventListener("visibilitychange", update); };
  }, []);
  const [campaign, setCampaign] = useState<SeasonalCampaignConfig>(DEFAULT_SEASONAL_CAMPAIGN);
  const [userChoice, setUserChoice] = useState<SeasonalThemeKey | null>(null);
  const [showEntrance, setShowEntrance] = useState(true);

  // Load user preference from localStorage or listen to theme change event
  useEffect(() => {
    try {
      const stored = localStorage.getItem("ar-season-theme");
      if (stored === "navidad" || stored === "none") {
        setUserChoice(stored as SeasonalThemeKey);
      }
    } catch {
      // ignore
    }

    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ key: SeasonalThemeKey }>).detail;
      if (detail && detail.key !== undefined) {
        setUserChoice(detail.key);
      }
    };

    window.addEventListener("ar-season-theme-change", handler);
    return () => window.removeEventListener("ar-season-theme-change", handler);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setShowEntrance(false), 5000);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    let mounted = true;
    loadPublicStoreSettings()
      .then((data) => {
        const raw = data?.seasonalCampaign ?? data?.shippingRules?.seasonalCampaign;
        if (!mounted || !raw || typeof raw !== "object") return;
        setCampaign((prev) => ({ ...prev, ...raw }));
      })
      .catch(() => {
        // Keep defaults when settings are unavailable.
      });
    return () => { mounted = false; };
  }, []);

  const scheduled = campaignInSeason(campaign, today) ? campaign.key : "none";
  const canToggleChristmas = scheduled === "navidad";
  const activeKey = canToggleChristmas && userChoice === "none" ? "none" : scheduled;
  const season = useMemo(() => ({ isNavidad: activeKey === "navidad", canToggleChristmas, active: activeKey !== "none" }), [activeKey, canToggleChristmas]);
  const intensity: SeasonalVisualIntensity = campaign.intensity ?? "full";
  const multiplier = intensity === "subtle" ? 0.45 : intensity === "medium" ? 0.72 : 1;

  const confetti = useMemo(
    () => Array.from({ length: Math.max(16, Math.round(50 * multiplier)) }, (_, idx) => idx),
    [multiplier]
  );
  const bats = useMemo(
    () => Array.from({ length: Math.max(8, Math.round(20 * multiplier)) }, (_, idx) => idx),
    [multiplier]
  );
  const ghosts = useMemo(
    () => Array.from({ length: Math.max(4, Math.round(12 * multiplier)) }, (_, idx) => idx),
    [multiplier]
  );
  const hearts = useMemo(
    () => Array.from({ length: Math.max(10, Math.round(24 * multiplier)) }, (_, idx) => idx),
    [multiplier]
  );
  const streamers = useMemo(
    () => Array.from({ length: Math.max(10, Math.round(28 * multiplier)) }, (_, idx) => idx),
    [multiplier]
  );
  const offers = useMemo(
    () => Array.from({ length: Math.max(8, Math.round(18 * multiplier)) }, (_, idx) => idx),
    [multiplier]
  );

  useEffect(() => {
    document.documentElement.setAttribute("data-season-theme", activeKey);
    document.documentElement.setAttribute("data-season-intensity", intensity);
    document.documentElement.dataset.seasonMotion = campaign.animationsEnabled === false ? "off" : "on";
    return () => {
      delete document.documentElement.dataset.seasonMotion;
      document.documentElement.setAttribute("data-season-theme", "none");
      document.documentElement.setAttribute("data-season-intensity", "full");
    };
  }, [activeKey, intensity, campaign.animationsEnabled]);

  return (
    <SeasonContext.Provider value={season}>
      {children}
      {activeKey !== "none" && activeKey !== "navidad" && (
        <div
          className={`seasonal-overlay seasonal-overlay-${intensity} ${showEntrance ? "seasonal-overlay-entrance" : ""}`}
          aria-hidden="true"
        >
          {/* Luxurious Liquid Ambient Lighting */}
          <div className="seasonal-art-blob seasonal-blob-1" />
          <div className="seasonal-art-blob seasonal-blob-2" />
          <div className="seasonal-art-blob seasonal-blob-3" />

          {/* Other seasonal campaigns retained cleanly */}
          {activeKey === "mundial_2026" && (
            <>
              <div className="seasonal-top-wave-banner" />
              <div className="seasonal-top-banner-glow" />
              <div className="seasonal-ribbon seasonal-ribbon-left" />
              <div className="seasonal-ribbon seasonal-ribbon-right" />
              {showEntrance && intensity !== "subtle" && (
                <div className="seasonal-confetti-layer">
                  {confetti.map((item) => (
                    <span
                      key={item}
                      className={`seasonal-confetti seasonal-confetti-${item % 6}`}
                    />
                  ))}
                </div>
              )}
            </>
      )}

      {activeKey === "halloween" && (
        <>
          <div className="seasonal-top-wave-banner seasonal-halloween-wave" />
          <div className="seasonal-web seasonal-web-left" />
          <div className="seasonal-web seasonal-web-right" />
          <div className="seasonal-moon" />
          <div className="seasonal-bat-layer">
            {bats.map((item) => (
              <span key={item} className="seasonal-bat">
                🦇
              </span>
            ))}
          </div>
          <div className="seasonal-ghost-layer">
            {ghosts.map((item) => (
              <span key={item} className="seasonal-ghost">
                👻
              </span>
            ))}
          </div>
        </>
      )}

      {activeKey === "independencia" && (
        <>
          <div className="seasonal-heritage-banner" />
          <div className="seasonal-ribbon seasonal-ribbon-left" />
          <div className="seasonal-ribbon seasonal-ribbon-right" />
          <div className="seasonal-streamer-layer">
            {streamers.map((item) => (
              <span
                key={item}
                className={`seasonal-streamer seasonal-streamer-${item % 3}`}
              />
            ))}
          </div>
        </>
      )}

      {activeKey === "amor_amistad" && (
        <>
          <div className="seasonal-top-wave-banner seasonal-love-wave" />
          <div className="seasonal-love-glow" />
          <div className="seasonal-heart-layer">
            {hearts.map((item) => (
              <span key={item} className={`seasonal-heart seasonal-heart-${item % 4}`}>
                {item % 5 === 0 ? "💘" : "❤"}
              </span>
            ))}
          </div>
        </>
      )}

      {activeKey === "black_week" && (
        <>
          <div className="seasonal-blackweek-border" />
          <div className="seasonal-offer-layer">
            {offers.map((item) => (
              <span key={item} className="seasonal-offer-badge">
                {item % 3 === 0 ? "-40%" : item % 3 === 1 ? "HOT" : "DEAL"}
              </span>
            ))}
          </div>
        </>
      )}
    </div>
      )}
    </SeasonContext.Provider>
  );
}
