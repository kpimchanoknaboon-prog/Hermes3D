"use client";

import { useEffect, useRef, useState } from "react";
import { HardHat, MessageSquare, Monitor, Pencil, Shirt, Video } from "lucide-react";
import {
  AGENT_HATS,
  AGENT_OUTFITS,
  type WardrobeItem,
  offered,
  setAgentHat,
  setAgentOutfit,
  useAgentHat,
  useAgentOutfit,
  useWardrobeReady,
} from "@/features/retro-office/state/agentHats";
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
  const [outfitsOpen, setOutfitsOpen] = useState(false);
  const [pcOpen, setPcOpen] = useState(false);
  const hat = useAgentHat(name);
  const outfit = useAgentOutfit(name);
  const wardrobe = useWardrobeReady();
  const hats = offered(AGENT_HATS, wardrobe);
  const outfits = offered(AGENT_OUTFITS, wardrobe);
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

  // Stacked game-menu buttons (AO, 5 Dec 2026): black, a thick white rim,
  // the icon on the left and the word big on the right.
  const item =
    "flex w-full items-center gap-3 rounded-xl border-[3px] border-white bg-black/85 px-3 py-2 text-[17px] text-white shadow-[0_3px_0_rgb(0_0_0/0.6)] transition-[transform,background-color] hover:-translate-y-px hover:bg-[#1d2128] active:translate-y-px";
  const icon = "shrink-0 text-white";
  const word = "ml-auto flex min-w-0 flex-col items-end text-right leading-tight";
  const hint = "max-w-[130px] truncate text-[11px] text-white/55";

  return (
    <div
      ref={boxRef}
      className="ship-hud fixed left-0 top-0 z-50 w-[230px]"
      onPointerDown={(event) => event.stopPropagation()}
    >
      <div
        className={`flex flex-col gap-2 transition-all duration-[90ms] ${
          shown ? "translate-y-0 opacity-100" : "translate-y-1 opacity-0"
        }`}
      >
        <div className="flex items-center gap-2 px-1">
          <span className="h-4 w-4 shrink-0 rounded-full border-[3px] border-[#101216]" style={{ background: colour }} />
          <span className="ship-text truncate text-[20px]">{name}</span>
        </div>
        <button type="button" className={item} onClick={onChat}>
          <MessageSquare size={26} strokeWidth={2.25} className={icon} />
          <span className={word}>คุยกับ {name}</span>
        </button>
        <button type="button" className={item} onClick={onFollow}>
          <Video size={26} strokeWidth={2.25} className={icon} />
          <span className={word}>หยุดตามดู</span>
        </button>
        {showHats ? (
          <button type="button" className={item} onClick={() => setHatsOpen((open) => !open)}>
            <HardHat size={26} strokeWidth={2.25} className={icon} />
            <span className={word}>
              เปลี่ยนหมวก
              <span className={hint}>{hats.find((entry) => entry.id === hat)?.label ?? ""}</span>
            </span>
          </button>
        ) : null}
        {showHats && hatsOpen ? <PickGrid items={hats} picked={hat} onPick={(id) => setAgentHat(name, id)} /> : null}
        {showHats && outfits.length > 1 ? (
          <button type="button" className={item} onClick={() => setOutfitsOpen((open) => !open)}>
            <Shirt size={26} strokeWidth={2.25} className={icon} />
            <span className={word}>
              เปลี่ยนชุด
              <span className={hint}>{outfits.find((entry) => entry.id === outfit)?.label ?? ""}</span>
            </span>
          </button>
        ) : null}
        {showHats && outfitsOpen ? (
          <PickGrid items={outfits} picked={outfit} onPick={(id) => setAgentOutfit(name, id)} />
        ) : null}
        {onPickComputer && computers.length > 0 ? (
          <button type="button" className={item} onClick={() => setPcOpen((open) => !open)}>
            <Monitor size={26} strokeWidth={2.25} className={icon} />
            <span className={word}>
              เลือกคอม
              <span className={hint}>{computerIndex !== null ? computers[computerIndex]?.label ?? "" : "ยังไม่มี"}</span>
            </span>
          </button>
        ) : null}
        {onPickComputer && pcOpen ? (
          <div className="flex flex-col gap-1 rounded-xl border-[3px] border-white/70 bg-black/80 p-1.5">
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
            <Pencil size={26} strokeWidth={2.25} className={icon} />
            <span className={word}>แก้ไขตัวละคร</span>
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** A two-column list of hats or outfits; long lists scroll inside the menu. */
function PickGrid({
  items,
  picked,
  onPick,
}: {
  items: WardrobeItem[];
  picked: string;
  onPick: (id: string) => void;
}) {
  return (
    <div className="grid max-h-56 grid-cols-2 gap-1 overflow-y-auto rounded-xl border-[3px] border-white/70 bg-black/80 p-1.5">
      {items.map((entry) => (
        <button
          key={entry.id}
          type="button"
          onClick={() => onPick(entry.id)}
          className={`truncate rounded-md px-2 py-1 text-[12px] transition-colors ${
            entry.id === picked ? "bg-white/90 text-[#15171b]" : "bg-white/5 text-white/75 hover:bg-white/12"
          }`}
        >
          {entry.label}
        </button>
      ))}
    </div>
  );
}
