"use client";

import { useEffect, useState, type RefObject } from "react";
import type { RenderAgent } from "@/features/retro-office/core/types";
import {
  focusLoftPlace,
  stopLoftFollow,
  useLoftFocusedPlaceId,
} from "@/features/retro-office/systems/loftCamera";
import {
  findSkyClickPlace,
  skyPlaceUsers,
} from "@/features/retro-office/objects/skyPlaceMagic";

/**
 * Sky Station: after a click on a piece of equipment or a desk, a small card
 * at the top says what it is for and who is using it now / walking to it
 * (read twice a second from the live agents).
 */

type Card = {
  emoji: string;
  name: string;
  use: string;
  color: string;
  using: string[];
  coming: string[];
};

export function SkyPlaceCard({
  agentLookupRef,
  actionsFor,
}: {
  agentLookupRef: RefObject<Map<string, RenderAgent>>;
  /** The Skeld: buttons that open what the place is for. */
  actionsFor?: (placeId: string) => Array<{ label: string; run: () => void }>;
}) {
  const placeId = useLoftFocusedPlaceId();
  // Test handle: window.__skyFocusPlace(id) does what clicking the place does.
  useEffect(() => {
    (globalThis as { __skyFocusPlace?: (id: string) => void }).__skyFocusPlace = (id) => {
      const place = findSkyClickPlace(id);
      if (place) {
        focusLoftPlace(id, [place.at[0], place.groundY() + place.height * 0.6, place.at[1]]);
      }
    };
  }, []);
  const [card, setCard] = useState<Card | null>(null);
  useEffect(() => {
    if (!placeId) return;
    const place = findSkyClickPlace(placeId);
    if (!place) return;
    const read = () => {
      const agents = agentLookupRef.current ? [...agentLookupRef.current.values()] : [];
      const { using, coming } = skyPlaceUsers(place, agents);
      setCard({
        emoji: place.emoji,
        name: place.name,
        use: place.use,
        color: place.color,
        using: using.map((agent) => agent.name),
        coming: coming.map((agent) => agent.name),
      });
    };
    read();
    const timer = window.setInterval(read, 500);
    return () => window.clearInterval(timer);
  }, [placeId, agentLookupRef]);
  if (!placeId || !card) return null;
  const status =
    card.using.length > 0
      ? `✨ กำลังใช้: ${card.using.join(", ")}`
      : card.coming.length > 0
        ? `🚶 กำลังเดินมา: ${card.coming.join(", ")}`
        : "🌙 ว่างอยู่";
  return (
    <div className="pointer-events-auto absolute left-1/2 top-[112px] z-20 -translate-x-1/2">
      <div
        className="flex min-w-[240px] items-center gap-3 rounded-2xl border border-white/15 bg-[#1c1030]/85 px-4 py-2 shadow-lg backdrop-blur-md"
        style={{ boxShadow: `0 0 18px ${card.color}33` }}
      >
        <span className="text-[20px] leading-none">{card.emoji}</span>
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-white">{card.name}</div>
          <div className="text-[11px] text-white/60">{card.use}</div>
          <div className="text-[12px]" style={{ color: card.color }}>
            {status}
          </div>
          {card.using.length > 0 && card.coming.length > 0 ? (
            <div className="text-[11px] text-white/55">🚶 กำลังเดินมา: {card.coming.join(", ")}</div>
          ) : null}
        </div>
        {actionsFor && placeId ? (
          <div className="flex flex-col gap-1">
            {actionsFor(placeId).map((action) => (
              <button
                key={action.label}
                type="button"
                onClick={action.run}
                className="whitespace-nowrap rounded-lg bg-white/90 px-3 py-1 text-[12px] font-semibold text-[#15171b] hover:bg-white"
              >
                {action.label}
              </button>
            ))}
          </div>
        ) : null}
        <button
          type="button"
          title="ปิด (กลับภาพรวม)"
          onClick={stopLoftFollow}
          className="ml-auto rounded-lg border border-white/15 px-2 py-0.5 text-[11px] text-white/70 hover:text-white"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
