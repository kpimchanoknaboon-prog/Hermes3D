import { withAssetVersion } from "@/features/retro-office/core/assetVersion";
import { SKY_JANITOR_GATE, skyBenchSeat } from "@/features/retro-office/core/skyPlaces";
import type { FacingPoint, JanitorActor } from "@/features/retro-office/core/types";

/**
 * Luffy (AO, 12 Dec 2026): not a bot, just a character who wanders the whole
 * ship. He walks to a spot anywhere on the floor, then stands a while, dances,
 * or goes and sits on a bench at the blue table. He rides the janitor walker
 * (role "janitor": no desk, no clicks, no chat, nobody bumps into him).
 *
 * Model: "Monkey D. Luffy (Small)" by Cyrone (Sketchfab, CC-BY-4.0), rigged
 * in Mixamo with Mixamo's Dwarf Idle, Walking, Male Sitting Pose and Twist
 * Dance. It is kept out of the repository like the wardrobe model: with no
 * luffy.glb on this server, there is no Luffy.
 */
export const LUFFY_NAME = "Luffy";
export const LUFFY_FILE = "luffy.glb";
const LUFFY_URL = "/office-assets/models/characters/" + LUFFY_FILE;

let luffyCheck: Promise<boolean> | null = null;
/** Whether this server has the Luffy model (asked once per page load). */
export const checkLuffy = (): Promise<boolean> => {
  luffyCheck ??= fetch(withAssetVersion(LUFFY_URL), { method: "HEAD" })
    .then((response) => response.ok)
    .catch(() => false);
  return luffyCheck;
};

export const buildLuffyActor = (): JanitorActor => ({
  id: "npc:luffy",
  name: LUFFY_NAME,
  role: "janitor",
  status: "working",
  color: "#c51111",
  item: "cleaning",
  janitorTool: "none",
  // In from Navigation, like the janitors.
  janitorRoute: [SKY_JANITOR_GATE],
  janitorPauseMs: 0,
  janitorDespawnAt: Number.POSITIVE_INFINITY,
  roamer: true,
});

export type LuffyStop = {
  target: FacingPoint;
  pauseState: "standing" | "dancing" | "sitting";
  pauseMs: number;
};

/** The next thing Luffy does: where he walks, and what he does there. */
export const pickLuffyStop = (
  pickRoamPoint: () => { x: number; y: number } | null,
): LuffyStop | null => {
  const roll = Math.random();
  if (roll < 0.2) {
    return { target: skyBenchSeat(Math.floor(Math.random() * 6)), pauseState: "sitting", pauseMs: 15_000 + Math.random() * 15_000 };
  }
  const point = pickRoamPoint();
  if (!point) return null;
  // Looks round to a random side when he gets there.
  const target: FacingPoint = { x: point.x, y: point.y, facing: Math.random() * Math.PI * 2 };
  return roll < 0.45
    ? { target, pauseState: "dancing", pauseMs: 9_000 + Math.random() * 6_000 }
    : { target, pauseState: "standing", pauseMs: 4_000 + Math.random() * 6_000 };
};
