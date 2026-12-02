"use client";

import { useEffect, useState, type RefObject } from "react";
import type { RenderAgent } from "@/features/retro-office/core/types";
import {
  setLoftShot,
  stopLoftFollow,
  useLoftFollowedAgentId,
} from "@/features/retro-office/systems/loftCamera";

/**
 * Sky Station: while the camera follows a clicked agent, a small card at the
 * top says who it is and what they are doing right now (read twice a second
 * from the live agent, so it changes as they walk, sit or chat).
 */

type Card = { name: string; doing: string; task: string | null; tone: string };

const describe = (agent: RenderAgent): Card => {
  const isError = agent.status === "error";
  const working = agent.status === "working";
  let doing: string;
  if (isError) doing = "⚠️ มีปัญหา รอ AO ดู";
  else if (working && agent.state === "sitting") doing = "⌨️ กำลังพิมพ์งานที่โต๊ะเวทมนตร์";
  else if (working) doing = "🚶 กำลังเดินข้ามสะพานไปโต๊ะทำงาน";
  else if (agent.loftHuddleId) doing = "💬 กำลังคุยกับเพื่อนในวง";
  else if (agent.state === "walking") doing = "🧭 เดินเล่นสำรวจเกาะ";
  else if (agent.state === "sitting") doing = "☕ นั่งพักที่โต๊ะ";
  else doing = "🌤️ ยืนพักชมวิว";
  const subtitle = "subtitle" in agent ? agent.subtitle : null;
  return {
    name: agent.name,
    doing,
    task: working && subtitle ? subtitle : null,
    tone: isError ? "#ff8a8a" : working ? "#8fe8ff" : "#ffc6ee",
  };
};

export function SkyAgentCard({
  agentLookupRef,
}: {
  agentLookupRef: RefObject<Map<string, RenderAgent>>;
}) {
  const agentId = useLoftFollowedAgentId();
  // Test handle: window.__skyFollow(id) does what clicking the agent does.
  useEffect(() => {
    (globalThis as { __skyFollow?: (id: string) => void }).__skyFollow = (id) =>
      setLoftShot("agent", id);
  }, []);
  const [card, setCard] = useState<Card | null>(null);
  useEffect(() => {
    if (!agentId) return;
    const read = () => {
      const agent = agentLookupRef.current?.get(agentId);
      setCard(agent ? describe(agent) : null);
    };
    read();
    const timer = window.setInterval(read, 500);
    return () => window.clearInterval(timer);
  }, [agentId, agentLookupRef]);
  if (!agentId || !card) return null;
  return (
    <div className="pointer-events-auto absolute left-1/2 top-[112px] z-20 -translate-x-1/2">
      <div
        className="flex min-w-[220px] items-center gap-3 rounded-2xl border border-white/15 bg-[#1c1030]/85 px-4 py-2 shadow-lg backdrop-blur-md"
        style={{ boxShadow: `0 0 18px ${card.tone}33` }}
      >
        <span
          className="h-2.5 w-2.5 shrink-0 rounded-full"
          style={{ background: card.tone, boxShadow: `0 0 8px ${card.tone}` }}
        />
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-white">{card.name}</div>
          <div className="text-[12px] text-white/80">{card.doing}</div>
          {card.task ? (
            <div className="max-w-[320px] truncate text-[11px] text-white/55">{card.task}</div>
          ) : null}
        </div>
        <button
          type="button"
          title="เลิกตามตัวนี้ (กลับภาพรวม)"
          onClick={stopLoftFollow}
          className="ml-auto rounded-lg border border-white/15 px-2 py-0.5 text-[11px] text-white/70 hover:text-white"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
