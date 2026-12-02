import { astar, ROAM_POINTS, type NavGrid } from "@/features/retro-office/core/navigation";
import type { RenderAgent } from "@/features/retro-office/core/types";
import { resolveAgentGlbBody } from "@/features/retro-office/objects/agentGlbBodies";

/**
 * Minion dance party: now and then the party dancers (minions) gather at a
 * spot and dance together, and if they happen to wander close to each other
 * on their own they break into a dance on the spot.
 *
 * Runs after the normal movement tick and only overrides the members while a
 * party is gathering or dancing, so the rest of the office logic is untouched.
 */

/** All dancers within this distance (canvas px) of their centre -> dance. */
const DANCE_RADIUS = 75;
/** Spots around the gathering point; spaced wider than the bump distance (40). */
const SPOT_RADIUS = 30;
const GATHER_TIMEOUT_MS = 30_000;
const DANCE_MIN_MS = 9_000;
const DANCE_EXTRA_MS = 5_000;
const COOLDOWN_MIN_MS = 60_000;
const COOLDOWN_EXTRA_MS = 60_000;
/** Chance per tick (~60/s) of calling a gathering once cooled down: ~every 40 s. */
const GATHER_CHANCE_PER_TICK = 1 / 2400;
/** A party needs at least this many (all three join whenever they can reach). */
const MIN_DANCERS = 2;

type PartyState =
  | { phase: "idle"; cooldownUntil: number }
  | {
      phase: "gather";
      members: string[];
      spots: Record<string, { x: number; y: number }>;
      center: { x: number; y: number };
      deadline: number;
    }
  | {
      phase: "dance";
      members: string[];
      spots: Record<string, { x: number; y: number }>;
      center: { x: number; y: number };
      until: number;
    };

export type MinionPartyRef = { current: PartyState };

export const createMinionPartyState = (): PartyState => ({
  phase: "idle",
  cooldownUntil: Date.now() + 20_000,
});

const isDancer = (agent: RenderAgent) =>
  Boolean(resolveAgentGlbBody(agent.name)?.partyDancer);

const isFree = (agent: RenderAgent) =>
  (agent.state === "walking" || agent.state === "standing") &&
  agent.status !== "working" &&
  agent.pingPongUntil === undefined &&
  agent.conversationGroupId === undefined &&
  agent.loftHuddleId === undefined &&
  agent.interactionTarget === undefined;

const centroid = (agents: RenderAgent[]) => ({
  x: agents.reduce((sum, a) => sum + a.x, 0) / agents.length,
  y: agents.reduce((sum, a) => sum + a.y, 0) / agents.length,
});

const allWithin = (agents: RenderAgent[], center: { x: number; y: number }) =>
  agents.every((a) => Math.hypot(a.x - center.x, a.y - center.y) <= DANCE_RADIUS);

const spotsAround = (center: { x: number; y: number }, ids: string[]) => {
  const spots: Record<string, { x: number; y: number }> = {};
  const turn = Math.random() * Math.PI * 2;
  ids.forEach((id, index) => {
    const angle = turn + (index / ids.length) * Math.PI * 2;
    spots[id] = {
      x: center.x + Math.cos(angle) * SPOT_RADIUS,
      y: center.y + Math.sin(angle) * SPOT_RADIUS,
    };
  });
  return spots;
};

let lastEvent = "";
const note = (event: string) => {
  lastEvent = `${new Date().toLocaleTimeString()} ${event}`;
};

const cooldown = (now: number): PartyState => ({
  phase: "idle",
  cooldownUntil: now + COOLDOWN_MIN_MS + Math.random() * COOLDOWN_EXTRA_MS,
});

export function applyMinionParty({
  agents,
  now,
  grid,
  partyRef,
}: {
  agents: RenderAgent[];
  now: number;
  grid: NavGrid;
  partyRef: MinionPartyRef;
}): RenderAgent[] {
  const party = partyRef.current;
  const dancers = agents.filter(isDancer);
  if (dancers.length < MIN_DANCERS) return agents;
  const byId = new Map(agents.map((a) => [a.id, a]));
  // Read-only peek for debugging: `window.__minionPartyInfo` in the console.
  (globalThis as { __minionPartyInfo?: unknown }).__minionPartyInfo = {
    phase: party.phase,
    lastEvent,
    dancers: dancers.map(
      (a) => `${a.name}@${Math.round(a.x)},${Math.round(a.y)}:${a.state}/${a.status}${isFree(a) ? " free" : ""}`,
    ),
  };

  if (party.phase === "idle") {
    // Test hook: run `window.__minionParty = true` in the console to call one now.
    const forced = (globalThis as { __minionParty?: boolean }).__minionParty === true;
    if (forced) (globalThis as { __minionParty?: boolean }).__minionParty = false;
    if (now < party.cooldownUntil && !forced) return agents;
    const free = dancers.filter(isFree);
    if (free.length < MIN_DANCERS) return agents;
    // Largest bunch of free dancers already close together.
    let cluster: RenderAgent[] = [];
    for (const a of free) {
      const near = free.filter(
        (b) => Math.hypot(a.x - b.x, a.y - b.y) <= DANCE_RADIUS * 1.5,
      );
      if (near.length > cluster.length) cluster = near;
    }
    const center = centroid(free);
    if (cluster.length >= MIN_DANCERS && allWithin(cluster, centroid(cluster))) {
      // Bumped into each other on their own: dance right here.
      note("dance (met by chance)");
      const spots: Record<string, { x: number; y: number }> = {};
      for (const a of cluster) spots[a.id] = { x: a.x, y: a.y };
      partyRef.current = {
        phase: "dance",
        members: cluster.map((a) => a.id),
        spots,
        center: centroid(cluster),
        until: now + DANCE_MIN_MS + Math.random() * DANCE_EXTRA_MS,
      };
    } else if ((forced || Math.random() < GATHER_CHANCE_PER_TICK) && ROAM_POINTS.length > 0) {
      // Meet in the middle if possible, otherwise at some reachable roam point.
      const candidates = [
        center,
        ...[...ROAM_POINTS].sort(() => Math.random() - 0.5),
      ];
      // Pick the point the most dancers can reach (all of them if possible).
      let point: { x: number; y: number } | null = null;
      let goers: RenderAgent[] = [];
      let spots: Record<string, { x: number; y: number }> = {};
      for (const candidate of candidates) {
        const trial = spotsAround(candidate, free.map((a) => a.id));
        const reach = free.filter(
          (a) => astar(a.x, a.y, trial[a.id].x, trial[a.id].y, grid).length > 0,
        );
        if (reach.length > goers.length) {
          point = candidate;
          goers = reach;
          spots = Object.fromEntries(reach.map((a) => [a.id, trial[a.id]]));
          if (reach.length === free.length) break;
        }
      }
      if (!point || goers.length < MIN_DANCERS) {
        note("gather skipped: no meeting point reachable by 2+");
        return agents;
      }
      const ids = goers.map((a) => a.id);
      note(`gather start: ${goers.map((a) => a.name).join(", ")}`);
      partyRef.current = {
        phase: "gather",
        members: ids,
        spots,
        center: { x: point.x, y: point.y },
        deadline: now + GATHER_TIMEOUT_MS,
      };
    } else {
      return agents;
    }
  }

  const current = partyRef.current;
  if (current.phase === "idle") return agents;
  const members = current.members
    .map((id) => byId.get(id))
    .filter((a): a is RenderAgent => Boolean(a));

  if (current.phase === "gather") {
    // Someone got called away (work, chat, left) or it is taking too long.
    if (
      members.length < current.members.length ||
      !members.every(isFree) ||
      now > current.deadline
    ) {
      note(
        `gather aborted: ${members.length}/${current.members.length} present, ` +
          `free=${members.filter(isFree).length}, timeout=${now > current.deadline}`,
      );
      partyRef.current = cooldown(now);
      return agents;
    }
    if (allWithin(members, current.center)) {
      const spots: Record<string, { x: number; y: number }> = {};
      for (const a of members) spots[a.id] = { x: a.x, y: a.y };
      note("dance (gathered)");
      partyRef.current = {
        phase: "dance",
        members: current.members,
        spots,
        center: centroid(members),
        until: now + DANCE_MIN_MS + Math.random() * DANCE_EXTRA_MS,
      };
    } else {
      // Keep everyone heading to their spot (roaming may pick a new target).
      return agents.map((agent) => {
        const spot = current.spots[agent.id];
        if (!spot) return agent;
        const onSpot = Math.hypot(agent.x - spot.x, agent.y - spot.y) < 4;
        if (onSpot) {
          return { ...agent, path: [], targetX: spot.x, targetY: spot.y, state: "standing" as const };
        }
        if (agent.targetX === spot.x && agent.targetY === spot.y && agent.path.length > 0) {
          return agent;
        }
        return {
          ...agent,
          targetX: spot.x,
          targetY: spot.y,
          path: astar(agent.x, agent.y, spot.x, spot.y, grid),
          state: "walking" as const,
        };
      });
    }
  }

  const dance = partyRef.current;
  if (dance.phase !== "dance") return agents;
  const stillHere = members.filter(
    (a) => a.status !== "working" && a.state !== "away" && a.state !== "sitting",
  );
  if (now > dance.until || stillHere.length < MIN_DANCERS) {
    note(`dance end: ${now > dance.until ? "time up" : "someone left"}`);
    partyRef.current = cooldown(now);
    return agents.map((agent) =>
      dance.members.includes(agent.id) && agent.state === "dancing"
        ? { ...agent, state: "standing" as const, path: [], targetX: agent.x, targetY: agent.y }
        : agent,
    );
  }
  return agents.map((agent) => {
    if (!dance.members.includes(agent.id)) return agent;
    // Stay exactly where the dance started.
    const { x, y } = dance.spots[agent.id] ?? { x: agent.x, y: agent.y };
    return {
      ...agent,
      x,
      y,
      targetX: x,
      targetY: y,
      path: [],
      state: "dancing" as const,
      // Face the middle of the group.
      facing: Math.atan2(dance.center.x - x, dance.center.y - y),
    };
  });
}
