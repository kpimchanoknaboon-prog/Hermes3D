"use client";

import { useEffect, useRef, useState } from "react";
import { HardHat, MessageSquare, Monitor, Pencil, Video } from "lucide-react";
import { AGENT_HATS, setAgentHat, useAgentHat } from "@/features/retro-office/state/agentHats";
import { agentMenuAnchor } from "@/features/retro-office/state/agentMenuAnchor";

/**
 * A click on an agent (in the scene or in the avatar row) no longer opens the
 * chat straight away (AO, 3 Dec 2026: it kept popping up by accident). A
 * small menu floats up at the click instead, and she picks what to do.
 */
export function AgentActionMenu({
  agentId,
  name,
  colour,
  x,
  y,
  showHats,
  canEdit,
  onChat,
  onFollow,
  onEdit,
  onClose,
  computers = [],
  computerIndex = null,
  onPickComputer,
}: {
  agentId: string;
  name: string;
  colour: string;
  x: number;
  y: number;
  showHats: boolean;
  canEdit: boolean;
  onChat: () => void;
  onFollow: () => void;
  onEdit: () => void;
  onClose: () => void;
  /** The computers she can give this agent (label, who sits there now). */
  computers?: Array<{ label: string; user: string | null }>;
  computerIndex?: number | null;
  onPickComputer?: (index: number) => void;
}) {
  const [hatsOpen, setHatsOpen] = useState(false);
  const [pcOpen, setPcOpen] = useState(false);
  const hat = useAgentHat(name);
  const [shown, setShown] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(true));
    return () => cancelAnimationFrame(frame);
  }, []);
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // Ride along with the agent (AO, 3 Dec 2026): each frame, sit just above
  // its head as the agent reports it (agentMenuAnchor), kept on screen.
  useEffect(() => {
    agentMenuAnchor.id = agentId;
    agentMenuAnchor.ok = false;
    let frame = 0;
    const place = () => {
      const box = boxRef.current;
      if (box) {
        const ax = agentMenuAnchor.ok ? agentMenuAnchor.x : x;
        const ay = agentMenuAnchor.ok ? agentMenuAnchor.y : y;
        // Beside the agent, not over it (its chat box sits above its head):
        // to the right, or the left near the right edge; kept on screen.
        const height = box.offsetHeight;
        const width = box.offsetWidth;
        const right = ax + 70 + width < window.innerWidth - 8;
        const left = right ? ax + 70 : Math.max(8, ax - 70 - width);
        const top = Math.min(Math.max(70, ay - 5), window.innerHeight - height - 70);
        box.style.transform = `translate(${Math.round(left)}px, ${Math.round(Math.max(8, top))}px)`;
      }
      frame = requestAnimationFrame(place);
    };
    place();
    return () => {
      cancelAnimationFrame(frame);
      if (agentMenuAnchor.id === agentId) agentMenuAnchor.id = null;
    };
  }, [agentId, x, y]);

  const item =
    "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] text-white/85 transition-colors hover:bg-white/10 hover:text-white";

  return (
    <div
      ref={boxRef}
      className="fixed left-0 top-0 z-50 w-[200px]"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div
        className={`overflow-hidden rounded-xl border border-white/10 bg-[#15171b]/95 p-1 shadow-2xl backdrop-blur-md transition-all duration-150 ${
          shown ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"
        }`}
      >
        <div className="flex items-center gap-2 px-2.5 pb-1.5 pt-1.5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: colour }} />
          <span className="truncate text-[13px] font-semibold text-white">{name}</span>
        </div>
        <div className="mx-1 mb-1 h-px bg-white/10" />
        <button type="button" className={item} onClick={onChat}>
          <MessageSquare size={15} className="shrink-0 text-white/60" />
          คุยกับ {name}
        </button>
        <button type="button" className={item} onClick={onFollow}>
          <Video size={15} className="shrink-0 text-white/60" />
          หยุดตามดู
        </button>
        {showHats ? (
          <button type="button" className={item} onClick={() => setHatsOpen((open) => !open)}>
            <HardHat size={15} className="shrink-0 text-white/60" />
            เปลี่ยนหมวก
            <span className="ml-auto text-[11px] text-white/40">
              {AGENT_HATS.find((entry) => entry.id === hat)?.label ?? ""}
            </span>
          </button>
        ) : null}
        {showHats && hatsOpen ? (
          <div className="grid grid-cols-2 gap-1 px-1 pb-1">
            {AGENT_HATS.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => setAgentHat(name, entry.id)}
                className={`truncate rounded-md px-2 py-1 text-[12px] transition-colors ${
                  entry.id === hat ? "bg-white/90 text-[#15171b]" : "bg-white/5 text-white/75 hover:bg-white/12"
                }`}
              >
                {entry.label}
              </button>
            ))}
          </div>
        ) : null}
        {onPickComputer && computers.length > 0 ? (
          <button type="button" className={item} onClick={() => setPcOpen((open) => !open)}>
            <Monitor size={15} className="shrink-0 text-white/60" />
            เลือกคอม
            <span className="ml-auto truncate text-[11px] text-white/40">
              {computerIndex !== null ? computers[computerIndex]?.label ?? "" : "ยังไม่มี"}
            </span>
          </button>
        ) : null}
        {onPickComputer && pcOpen ? (
          <div className="flex flex-col gap-1 px-1 pb-1">
            {computers.map((computer, index) => (
              <button
                key={index}
                type="button"
                onClick={() => onPickComputer(index)}
                className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 text-left text-[12px] transition-colors ${
                  index === computerIndex ? "bg-white/90 text-[#15171b]" : "bg-white/5 text-white/75 hover:bg-white/12"
                }`}
              >
                <span className="truncate">{computer.label}</span>
                {computer.user && index !== computerIndex ? (
                  <span className="shrink-0 text-[10px] opacity-60">{computer.user} ใช้อยู่</span>
                ) : null}
              </button>
            ))}
          </div>
        ) : null}
        {canEdit ? (
          <button type="button" className={item} onClick={onEdit}>
            <Pencil size={15} className="shrink-0 text-white/60" />
            แก้ไขตัวละคร
          </button>
        ) : null}
      </div>
    </div>
  );
}
