"use client";

import { useState } from "react";
import { AGENT_HATS, setAgentHat, useAgentHat } from "@/features/retro-office/state/agentHats";
import { agentTeamColour } from "@/features/retro-office/objects/agentGlbBodies";

/** One agent's row: its colour, name and a hat menu. */
function HatRow({ name }: { name: string }) {
  const hat = useAgentHat(name);
  return (
    <label className="flex items-center gap-2 text-[11px] text-amber-100/90">
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: agentTeamColour(name) }} />
      <span className="w-16 truncate">{name}</span>
      <select
        value={hat}
        onChange={(event) => setAgentHat(name, event.target.value)}
        className="flex-1 rounded-md border border-amber-900/40 bg-[#1c150c] px-1.5 py-0.5 text-[11px] text-amber-100 outline-none"
      >
        {AGENT_HATS.map((item) => (
          <option key={item.id} value={item.id}>
            {item.label}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The Skeld: a "Hats" button above the camera bar that opens a hat menu per agent. */
export function SkeldHatPicker({ names }: { names: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="pointer-events-auto absolute bottom-[104px] right-4 z-20 flex flex-col items-end gap-1">
      {open ? (
        <div className="flex w-56 flex-col gap-1.5 rounded-xl border border-amber-900/30 bg-[#120e08]/90 p-2.5 shadow-lg backdrop-blur-sm">
          {names.map((name) => (
            <HatRow key={name} name={name} />
          ))}
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className={`rounded-lg border px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors ${
          open
            ? "border-amber-200/40 bg-amber-100/10 text-amber-100"
            : "border-amber-900/30 bg-[#120e08]/80 text-amber-200/70 hover:text-amber-100"
        }`}
      >
        🎩 หมวก
      </button>
    </div>
  );
}
