import {
  AGENT_RADIUS,
  BUMP_FREEZE_MS,
  BUMP_RECOVERY_MS,
  SEPARATION_STRENGTH,
} from "@/features/retro-office/core/constants";
import { isRemoteOfficeAgentId, REMOTE_ROAM_POINTS } from "@/features/retro-office/core/district";
import { ROAM_POINTS } from "@/features/retro-office/core/navigation";
import { isLoftPointWalkable, pickLoftRoamPoint } from "@/features/retro-office/core/loftIsland";
import { getSkeldClearanceAt } from "@/features/retro-office/core/skeldClearance";
import type { RenderAgent } from "@/features/retro-office/core/types";
import { noteTalked, talkedRecently } from "@/features/retro-office/core/socialMemory";

type ApplyAgentCollisionBumpsArgs = {
  agents: RenderAgent[];
  now: number;
};

export function applyAgentCollisionBumps({
  agents,
  now,
}: ApplyAgentCollisionBumpsArgs): RenderAgent[] {
  const moved = [...agents];
  const collisionCellSize = AGENT_RADIUS * 4;
  const collisionBuckets = new Map<string, number[]>();
  for (let index = 0; index < moved.length; index += 1) {
    const agent = moved[index];
    if ("role" in agent && agent.role === "janitor") continue;
    const bucketKey = `${Math.floor(agent.x / collisionCellSize)}:${Math.floor(
      agent.y / collisionCellSize,
    )}`;
    const bucket = collisionBuckets.get(bucketKey);
    if (bucket) bucket.push(index);
    else collisionBuckets.set(bucketKey, [index]);
  }

  const pendingTalks: string[][] = [];
  for (let i = 0; i < moved.length; i += 1) {
    const mi = moved[i];
    if ("role" in mi && mi.role === "janitor") continue;
    if (
      moved[i].state === "sitting" ||
      moved[i].state === "working_out" ||
      moved[i].state === "dancing"
    )
      continue;
    if (moved[i].pingPongUntil !== undefined && moved[i].state !== "walking")
      continue;
    // Conversation members are exempt while walking to and standing in the
    // huddle: circle slots are spaced wider than the bump distance, and a
    // bump's escape-reroute would trap approaching members in a loop of
    // freeze, escape, and walk-back at the circle's edge.
    if (moved[i].conversationGroupId !== undefined) continue;
    // Loft chat huddle members stand on their circle spots (spaced apart).
    if (moved[i].loftHuddleId !== undefined) continue;
    if (moved[i].bumpedUntil !== undefined) continue;
    if ((moved[i].collisionCooldownUntil ?? 0) > now) continue;
    let sx = 0,
      sy = 0,
      fx = 0,
      fy = 0;
    const partners: string[] = [];
    const bucketX = Math.floor(mi.x / collisionCellSize);
    const bucketY = Math.floor(mi.y / collisionCellSize);
    for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
      for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
        const bucket = collisionBuckets.get(
          `${bucketX + offsetX}:${bucketY + offsetY}`,
        );
        if (!bucket) continue;
        for (const j of bucket) {
          if (i === j) continue;
          const mj = moved[j];
          if ("role" in mj && mj.role === "janitor") continue;
          let ddx = moved[i].x - moved[j].x;
          let ddy = moved[i].y - moved[j].y;
          const d = Math.hypot(ddx, ddy);
          const minDist = AGENT_RADIUS * 2;
          if (d < minDist) {
            if (d === 0) {
              ddx = Math.random() - 0.5;
              ddy = Math.random() - 0.5;
            }
            const effD = Math.max(d, 0.01);
            const effNorm = Math.hypot(ddx, ddy) || 1;
            partners.push(moved[j].id);
            const push = (1 - effD / minDist) * SEPARATION_STRENGTH;
            sx += (ddx / effNorm) * push;
            sy += (ddy / effNorm) * push;
            fx += (-ddx / effNorm) * push;
            fy += (-ddy / effNorm) * push;
          }
        }
      }
    }
    if (sx === 0 && sy === 0) continue;
    // Everyone here talked with this agent lately: no second stop-and-chat,
    // just brush past and keep walking (AO, 9 Dec 2026).
    if (partners.every((id) => talkedRecently(moved[i].id, id, now))) {
      moved[i] = { ...moved[i], collisionCooldownUntil: now + BUMP_RECOVERY_MS };
      continue;
    }
    // Recorded after the loop, so both agents of a pair stop together.
    pendingTalks.push([moved[i].id, ...partners]);
    const pushMag = Math.hypot(sx, sy);
    const norm = pushMag || 1;
    let bestDot = -Infinity;
    const roamCandidates = isRemoteOfficeAgentId(moved[i].id)
      ? REMOTE_ROAM_POINTS
      : ROAM_POINTS;
    let escapeTarget = roamCandidates[0];
    for (const rp of roamCandidates) {
      const rdx = rp.x - moved[i].x,
        rdy = rp.y - moved[i].y;
      const rdist = Math.hypot(rdx, rdy) || 1;
      const dot = (rdx / rdist) * (sx / norm) + (rdy / rdist) * (sy / norm);
      if (dot > bestDot) {
        bestDot = dot;
        escapeTarget = rp;
      }
    }
    // Loft: the office roam points mean nothing on the islands; step away to
    // a reachable hill-top spot instead.
    {
      const loftEscape = pickLoftRoamPoint(moved[i].x, moved[i].y);
      if (loftEscape) escapeTarget = loftEscape;
    }
    // Debug aid: set window.__bumpLog = [] in the console to record bumps.
    const bumpLog = (globalThis as { __bumpLog?: Array<[string, number]> }).__bumpLog;
    if (bumpLog) bumpLog.push([moved[i].id, now]);
    moved[i] = {
      ...moved[i],
      facing: Math.atan2(fx || sx, fy || sy),
      state: "standing",
      path: [],
      targetX: escapeTarget.x,
      targetY: escapeTarget.y,
      bumpedUntil: now + BUMP_FREEZE_MS,
      bumpTalkUntil: now + BUMP_FREEZE_MS,
    };
  }
  for (const ids of pendingTalks) noteTalked(ids, now);

  return moved;
}

/** Bodies closer than this (canvas px, centre to centre) are stacked. */
const PERSONAL_SPACE = 40;
/** How far a stacked, standing agent eases aside per tick (canvas px). */
const SPREAD_STEP = 0.8;

/**
 * Agents standing on top of each other ease apart, a little each tick, onto
 * open floor (AO, 6 Dec 2026: "sometimes they stand inside each other").
 * Only standing agents move; anyone sitting, dancing or in a chat circle
 * stays put but still counts as someone to keep clear of.
 */
export function spreadStackedAgents(agents: RenderAgent[]): RenderAgent[] {
  let changed = false;
  const result = agents.map((agent, i) => {
    if (agent.state !== "standing" || agent.loftHuddleId !== undefined) return agent;
    if ("role" in agent && agent.role === "janitor") return agent;
    let pushX = 0;
    let pushY = 0;
    for (let j = 0; j < agents.length; j += 1) {
      if (i === j) continue;
      const other = agents[j];
      if (other.state === "away") continue;
      let dx = agent.x - other.x;
      let dy = agent.y - other.y;
      let distance = Math.hypot(dx, dy);
      if (distance >= PERSONAL_SPACE) continue;
      if (distance < 0.01) {
        // Exactly on top: split by id so the two go opposite ways.
        const angle = agent.id < other.id ? 0.7 : 0.7 + Math.PI;
        dx = Math.cos(angle);
        dy = Math.sin(angle);
        distance = 1;
      }
      const weight = 1 - Math.min(distance, PERSONAL_SPACE) / PERSONAL_SPACE;
      pushX += (dx / distance) * weight;
      pushY += (dy / distance) * weight;
    }
    const length = Math.hypot(pushX, pushY);
    if (length < 1e-6) return agent;
    const nx = agent.x + (pushX / length) * SPREAD_STEP;
    const ny = agent.y + (pushY / length) * SPREAD_STEP;
    if (!isLoftPointWalkable(nx, ny) || (getSkeldClearanceAt(nx, ny) ?? 1) < 0.15) return agent;
    changed = true;
    // Position only: the target stays, so errands still count as arrived.
    return { ...agent, x: nx, y: ny };
  });
  return changed ? result : agents;
}
