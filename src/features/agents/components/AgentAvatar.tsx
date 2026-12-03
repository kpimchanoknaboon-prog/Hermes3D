import Image from "next/image";
import { useMemo } from "react";
import type { AgentAvatarProfile } from "@/lib/avatars/profile";

import { buildAvatarDataUrl } from "@/lib/avatars/multiavatar";
import { buildAgentAvatarPortraitDataUrl } from "@/lib/avatars/profilePortrait";
import { crewPortraitDataUrl } from "@/lib/avatars/crewPortrait";
import { IS_SKELD_STYLE } from "@/features/retro-office/core/officeStyle";
import { agentTeamColour } from "@/features/retro-office/objects/agentGlbBodies";

type AgentAvatarProps = {
  seed: string;
  name: string;
  avatarProfile?: AgentAvatarProfile | null;
  avatarUrl?: string | null;
  size?: number;
  isSelected?: boolean;
};

export const AgentAvatar = ({
  seed,
  name,
  avatarProfile,
  avatarUrl,
  size = 112,
  isSelected = false,
}: AgentAvatarProps) => {
  const src = useMemo(() => {
    // Among Us style: the agent is a crewmate in its team colour, so the
    // picture is too (AO, 3 Dec 2026: the chat avatar didn't match the model).
    if (IS_SKELD_STYLE) {
      const crew = crewPortraitDataUrl(agentTeamColour(name));
      if (crew) return crew;
    }
    if (avatarProfile) return buildAgentAvatarPortraitDataUrl(avatarProfile);
    const trimmed = avatarUrl?.trim();
    if (trimmed) return trimmed;
    return buildAvatarDataUrl(seed);
  }, [avatarProfile, avatarUrl, name, seed]);

  return (
    <div
      className={`flex items-center justify-center overflow-hidden rounded-full border border-border/80 bg-card transition-transform duration-300 ${isSelected ? "agent-avatar-selected scale-[1.02]" : ""}`}
      style={{ width: size, height: size }}
    >
      <Image
        className="pointer-events-none h-full w-full select-none"
        src={src}
        alt={`Avatar for ${name}`}
        width={size}
        height={size}
        unoptimized
        draggable={false}
      />
    </div>
  );
};
