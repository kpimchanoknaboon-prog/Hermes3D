import { getSkeldClearanceAt, hasOpenLine } from "@/features/retro-office/core/skeldClearance";
import { astar, type NavGrid } from "@/features/retro-office/core/navigation";
import {
  isLoftHillPoint,
  isLoftPointWalkable,
  pickLoftHillPoint,
} from "@/features/retro-office/core/loftIsland";
import type { RenderAgent } from "@/features/retro-office/core/types";

/**
 * Loft chat huddles (AO, 3 Dec 2026): free agents on the hill tops gather in
 * a small circle, face each other and take turns talking. Two or more free
 * agents close together start one on the spot; now and then the free agents
 * are called together on a hill top.
 *
 * Runs after the normal movement tick, and only
 * overrides the members while a huddle is gathering or talking, so the rest of
 * the office logic is untouched. Members carry `loftHuddleId`, which keeps the
 * collision bumps off them.
 */

/** Free agents within this distance (canvas px) of each other start a huddle. */
const NEAR_RADIUS = 150;
/**
 * Circle radius (canvas px) by member count: neighbours stand 46 px (0.8 m)
 * apart, a natural chatting distance, still wider than the bump distance.
 * Was 34 + 8n: two agents chatted 1.8 m apart (AO, 6 Dec 2026).
 */
const circleRadius = (count: number) => Math.max(24, 23 / Math.sin(Math.PI / Math.max(2, count)));
const GATHER_TIMEOUT_MS = 25_000;
const TALK_MIN_MS = 12_000;
const TALK_EXTRA_MS = 8_000;
const TURN_MS = 2_400;
const COOLDOWN_MIN_MS = 15_000;
const COOLDOWN_EXTRA_MS = 20_000;
/** Chance per tick (~60/s) of calling the free agents together: ~every 50 s. */
const CALL_CHANCE_PER_TICK = 1 / 3000;
const MAX_MEMBERS = 5;

type Spot = { x: number; y: number };

export type LoftHuddleState =
  | { phase: "idle"; cooldownUntil: number }
  | {
      phase: "gather" | "talk";
      id: string;
      members: string[];
      spots: Record<string, Spot>;
      center: Spot;
      deadline: number;
      until: number;
      speakerIndex: number;
      nextTurnAt: number;
    };

export type LoftHuddleRef = { current: LoftHuddleState };

export const createLoftHuddleState = (): LoftHuddleState => ({
  phase: "idle",
  cooldownUntil: Date.now() + 8_000,
});

/** The current huddle, read by the effects layer (lines, emotes). */
let published: LoftHuddleState = createLoftHuddleState();
export const getLoftHuddle = () => published;

const isFree = (agent: RenderAgent) =>
  (agent.state === "walking" || agent.state === "standing") &&
  agent.status !== "working" &&
  agent.status !== "error" &&
  agent.pingPongUntil === undefined &&
  agent.conversationGroupId === undefined &&
  isUnbusyTarget(agent) &&
  agent.bumpedUntil === undefined &&
  !("role" in agent && (agent as { role?: string }).role === "janitor");

/**
 * No errand: idle agents keep a stale "desk" label from when they were
 * spawned, which is not an errand (they only go to the desk to work).
 */
const isUnbusyTarget = (agent: RenderAgent) =>
  agent.interactionTarget === undefined ||
  (agent.interactionTarget === "desk" && agent.status !== "working");

const centroid = (agents: RenderAgent[]): Spot => ({
  x: agents.reduce((sum, a) => sum + a.x, 0) / agents.length,
  y: agents.reduce((sum, a) => sum + a.y, 0) / agents.length,
});

/** Circle spots round a centre, all on walkable hill top; null if any is not. */
const spotsAround = (center: Spot, ids: string[]): Record<string, Spot> | null => {
  const radius = circleRadius(ids.length);
  // Try a few turns of the circle so a spot that is off the edge can move.
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const turn = Math.random() * Math.PI * 2;
    const spots: Record<string, Spot> = {};
    let ok = true;
    ids.forEach((id, index) => {
      const angle = turn + (index / ids.length) * Math.PI * 2;
      const spot = {
        x: center.x + Math.cos(angle) * radius,
        y: center.y + Math.sin(angle) * radius,
      };
      // On the floor with room to stand, and in sight of the middle: no
      // chatting through a wall from the corridor into a room.
      if (
        !isLoftHillPoint(spot.x, spot.y) ||
        (getSkeldClearanceAt(spot.x, spot.y) ?? 1) < 0.2 ||
        !hasOpenLine(center, spot)
      ) {
        ok = false;
      }
      spots[id] = spot;
    });
    if (ok && isLoftPointWalkable(center.x, center.y)) return spots;
  }
  return null;
};

let lastEvent = "";
const note = (event: string) => {
  lastEvent = `${new Date().toLocaleTimeString()} ${event}`;
};

const cooldown = (now: number): LoftHuddleState => ({
  phase: "idle",
  cooldownUntil: now + COOLDOWN_MIN_MS + Math.random() * COOLDOWN_EXTRA_MS,
});

const release = (agents: RenderAgent[], ids: string[]) =>
  agents.map((agent) =>
    ids.includes(agent.id) && agent.loftHuddleId !== undefined
      ? { ...agent, loftHuddleId: undefined }
      : agent,
  );

/** Face from a to b, in the agents' facing convention. */
const faceToward = (from: Spot, to: Spot) => Math.atan2(to.x - from.x, to.y - from.y);

export function applyLoftHuddle({
  agents,
  now,
  grid,
  huddleRef,
}: {
  agents: RenderAgent[];
  now: number;
  grid: NavGrid;
  huddleRef: LoftHuddleRef;
}): RenderAgent[] {
  const out = applyInner({ agents, now, grid, huddleRef });
  published = huddleRef.current;
  return out;
}

function applyInner({
  agents,
  now,
  grid,
  huddleRef,
}: {
  agents: RenderAgent[];
  now: number;
  grid: NavGrid;
  huddleRef: LoftHuddleRef;
}): RenderAgent[] {
  const state = huddleRef.current;
  const byId = new Map(agents.map((a) => [a.id, a]));
  (globalThis as { __loftHuddleInfo?: unknown }).__loftHuddleInfo = {
    phase: state.phase,
    lastEvent,
    members: state.phase === "idle" ? [] : state.members.map((id) => byId.get(id)?.name ?? id),
    agents: agents.map(
      (a) =>
        `${a.name}@${Math.round(a.x)},${Math.round(a.y)} ${a.state}/${a.status}` +
        `${a.interactionTarget ? ` it=${a.interactionTarget}` : ""}` +
        `${isLoftHillPoint(a.x, a.y) ? " hill" : isLoftPointWalkable(a.x, a.y) ? " deck" : " OFF"}` +
        `${isFree(a) ? " free" : ""}`,
    ),
  };

  if (state.phase === "idle") {
    // Test hook: `window.__loftHuddle = true` in the console calls one now.
    const forced = (globalThis as { __loftHuddle?: boolean }).__loftHuddle === true;
    if (forced) (globalThis as { __loftHuddle?: boolean }).__loftHuddle = false;
    if (now < state.cooldownUntil && !forced) return agents;
    const free = agents.filter((a) => isFree(a) && a.loftHuddleId === undefined);
    if (free.length < 2) return agents;
    // The biggest bunch of free agents close together on the hills.
    let cluster: RenderAgent[] = [];
    for (const a of free) {
      if (!isLoftHillPoint(a.x, a.y)) continue;
      const near = free.filter(
        (b) =>
          isLoftHillPoint(b.x, b.y) &&
          Math.hypot(a.x - b.x, a.y - b.y) <= NEAR_RADIUS &&
          hasOpenLine(a, b),
      );
      if (near.length > cluster.length) cluster = near;
    }
    let goers: RenderAgent[] = [];
    let center: Spot | null = null;
    let spots: Record<string, Spot> | null = null;
    const tryCenter = (candidate: Spot, group: RenderAgent[]) => {
      const ids = group.slice(0, MAX_MEMBERS).map((a) => a.id);
      const trial = spotsAround(candidate, ids);
      if (!trial) return false;
      const reach = group
        .slice(0, MAX_MEMBERS)
        .filter((a) => astar(a.x, a.y, trial[a.id].x, trial[a.id].y, grid).length > 0 ||
          Math.hypot(a.x - trial[a.id].x, a.y - trial[a.id].y) < 6);
      if (reach.length < 2) return false;
      goers = reach;
      center = candidate;
      spots = Object.fromEntries(reach.map((a) => [a.id, trial[a.id]]));
      return true;
    };
    if (cluster.length >= 2) {
      // Met by chance: talk right about here.
      const middle = centroid(cluster);
      if (!tryCenter(middle, cluster)) {
        for (const a of cluster) if (tryCenter({ x: a.x, y: a.y }, cluster)) break;
      }
    }
    if (!center && (forced || Math.random() < CALL_CHANCE_PER_TICK)) {
      // Call the free agents together on a hill top.
      for (let attempt = 0; attempt < 12 && !center; attempt += 1) {
        const point = pickLoftHillPoint();
        if (point) tryCenter(point, free);
      }
    }
    if (!center || !spots || goers.length < 2) {
      if (forced) note("huddle skipped: no spot reachable by 2+");
      return agents;
    }
    const id = `huddle-${now}`;
    const members = goers.map((a) => a.id);
    note(`gather: ${goers.map((a) => a.name).join(", ")}`);
    huddleRef.current = {
      phase: "gather",
      id,
      members,
      spots,
      center,
      deadline: now + GATHER_TIMEOUT_MS,
      until: 0,
      speakerIndex: 0,
      nextTurnAt: 0,
    };
  }

  const current = huddleRef.current;
  if (current.phase === "idle") return agents;
  const members = current.members
    .map((id) => byId.get(id))
    .filter((a): a is RenderAgent => Boolean(a));
  // Someone got work, an error, a real conversation, or left.
  const stillFree = members.filter(
    (a) =>
      a.status !== "working" &&
      a.status !== "error" &&
      a.state !== "sitting" &&
      a.state !== "away" &&
      a.state !== "dancing" &&
      a.conversationGroupId === undefined &&
      isUnbusyTarget(a),
  );
  if (stillFree.length < 2 || (current.phase === "gather" && now > current.deadline)) {
    note(`end (${stillFree.length < 2 ? "members left" : "gather timed out"})`);
    huddleRef.current = cooldown(now);
    return release(agents, current.members);
  }
  const stillIds = new Set(stillFree.map((a) => a.id));

  if (current.phase === "gather") {
    const arrived = stillFree.every((a) => {
      const spot = current.spots[a.id];
      return Math.hypot(a.x - spot.x, a.y - spot.y) < 8;
    });
    if (arrived) {
      note("talk");
      huddleRef.current = {
        ...current,
        phase: "talk",
        members: stillFree.map((a) => a.id),
        until: now + TALK_MIN_MS + Math.random() * TALK_EXTRA_MS,
        speakerIndex: 0,
        nextTurnAt: now + TURN_MS,
      };
    } else {
      return agents.map((agent) => {
        if (!stillIds.has(agent.id)) {
          return current.members.includes(agent.id) ? { ...agent, loftHuddleId: undefined } : agent;
        }
        const spot = current.spots[agent.id];
        if (Math.hypot(agent.x - spot.x, agent.y - spot.y) < 8) {
          return {
            ...agent,
            loftHuddleId: current.id,
            x: spot.x,
            y: spot.y,
            path: [],
            targetX: spot.x,
            targetY: spot.y,
            state: "standing" as const,
            facing: faceToward(spot, current.center),
          };
        }
        if (agent.targetX === spot.x && agent.targetY === spot.y && agent.path.length > 0) {
          return agent.loftHuddleId === current.id ? agent : { ...agent, loftHuddleId: current.id };
        }
        return {
          ...agent,
          loftHuddleId: current.id,
          targetX: spot.x,
          targetY: spot.y,
          path: astar(agent.x, agent.y, spot.x, spot.y, grid),
          state: "walking" as const,
        };
      });
    }
  }

  const talk = huddleRef.current;
  if (talk.phase !== "talk") return agents;
  if (now > talk.until) {
    note("end (time up)");
    huddleRef.current = cooldown(now);
    return release(agents, talk.members);
  }
  let speakerIndex = talk.speakerIndex;
  if (now >= talk.nextTurnAt) {
    // Pass the turn to someone else in the circle.
    const step = 1 + Math.floor(Math.random() * Math.max(1, talk.members.length - 1));
    speakerIndex = (talk.speakerIndex + step) % talk.members.length;
    huddleRef.current = { ...talk, speakerIndex, nextTurnAt: now + TURN_MS + Math.random() * 1200 };
  }
  const speakerId = talk.members[speakerIndex];
  const speakerSpot = talk.spots[speakerId] ?? talk.center;
  return agents.map((agent) => {
    if (!talk.members.includes(agent.id)) return agent;
    if (!stillIds.has(agent.id)) return { ...agent, loftHuddleId: undefined };
    const spot = talk.spots[agent.id];
    const speaking = agent.id === speakerId;
    // The speaker faces the middle and turns a little as they talk; the
    // others look at the speaker.
    const facing = speaking
      ? faceToward(spot, talk.center) + Math.sin(now / 420) * 0.35
      : faceToward(spot, speakerSpot);
    return {
      ...agent,
      loftHuddleId: talk.id,
      x: spot.x,
      y: spot.y,
      targetX: spot.x,
      targetY: spot.y,
      path: [],
      state: "standing" as const,
      facing,
      ...(speaking ? { bumpTalkUntil: now + 400 } : {}),
    };
  });
}
