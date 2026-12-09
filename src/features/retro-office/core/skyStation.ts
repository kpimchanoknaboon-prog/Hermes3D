import { CANVAS_H, CANVAS_W, SCALE } from "@/features/retro-office/core/constants";
import { snapToLoftIsland } from "@/features/retro-office/core/loftIsland";
import type { FurnitureItem } from "@/features/retro-office/core/types";
import * as AU from "@/features/retro-office/core/skeld";
import { nudgeToOpenFloor } from "@/features/retro-office/core/skeldClearance";

/**
 * Sky Station style (AO, 3 Dec 2026): its own scene, kept apart from Loft.
 * The whole scene is one model made in Blender (blender/sky-station.blend):
 * the cloud-station islands, AO's work island (hill_4 moved out, house
 * removed), AO's bridge to the main island (hill_1), starry clouds under the
 * work island and 8 desk sets from Sketchfab. It is exported in world units,
 * so it loads at the origin with no transform.
 *
 * The ground the agents walk on is measured in Blender too and shipped as
 * sky-station-ground.json (one height per nav cell), so the page never rays
 * the model, not even once at load.
 *
 * The 4 magical desks (dark purple wood, gold trim, crystal ball, pink-blue
 * hologram, pastel velvet stool) are modelled in that file (mg_desk /
 * mg_chair), AO 3 Dec 2026.
 */

// The Skeld (core/skeld.ts) is built the same way: its numbers replace
// Sky Station's here and in core/skyPlaces.ts when that style is on.
export const SKY_STATION_URL = AU.SKELD_URL;
export const SKY_STATION_GROUND_URL = AU.SKELD_GROUND_URL;
/** Draco decoder files (copied from three/examples/jsm/libs/draco/gltf). */
export const SKY_DRACO_PATH = "/draco/";

/** Where the overview camera looks: the middle of the whole scene. */
export const SKY_CAMERA_TARGET: [number, number, number] = AU.SKELD_CAMERA_TARGET;
export const SKY_OVERVIEW_ZOOM = AU.SKELD_OVERVIEW_ZOOM;

/**
 * Chair centres (world x, z) of the 4 desk sets on the work island, in an
 * arc open towards the bridge: two at the back, one forward at each end.
 * Each chair faces +z to its desk (the end desks are turned 14 degrees in
 * the model only). Every chair is reachable on the nav grid, and each chair's
 * nav cell lies outside its desk's (canvas y mod 25 >= 20). Must match the
 * mg_set_* objects in blender/sky-station.blend.
 */
export const SKY_DESK_SEATS: Array<[number, number]> = AU.SKELD_DESK_SEATS;
/** Yaw (radians, about +y) of each desk set in the model. */
export const SKY_DESK_YAW = AU.SKELD_DESK_YAW;
/** Desk centre from its chair, before the yaw (world z). */
/**
 * Sky Station props and agents are 2/3 of their first size (AO, 3 Dec 2026):
 * agents at 1x instead of 1.5x, desks, chairs and equipment shrunk to match.
 */
export const SKY_SIZE = 2 / 3;
export const SKY_DESK_OFFSET = 0.48 * SKY_SIZE;
/** Desk top height above the ground under the chair. */
export const SKY_DESK_TOP = 0.78 * SKY_SIZE;

/** Desk top relative to its chair (world units): x span and z span. */
const DESK_SPAN = {
  x: [-0.62 * SKY_SIZE, 0.62 * SKY_SIZE] as [number, number],
  z: [0.15 * SKY_SIZE, 0.81 * SKY_SIZE] as [number, number],
};

const toCanvas = (worldX: number, worldZ: number) => ({
  x: worldX / SCALE + CANVAS_W / 2,
  y: worldZ / SCALE + CANVAS_H / 2,
});

/** The Skeld: the facing (yaw) for an agent sitting at the seat at canvas (x, y). */
export function skeldDeskFacing(canvasX: number, canvasY: number): number | null {
  let best = -1;
  let bestDistance = 20;
  SKY_DESK_SEATS.forEach(([seatX, seatZ], index) => {
    const seat = toCanvas(seatX, seatZ);
    const distance = Math.hypot(seat.x - canvasX, seat.y - canvasY);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return best < 0 ? null : (SKY_DESK_YAW[best] ?? 0);
}

/**
 * The Skeld: where a body seated near (x, y) is drawn, in world units: the
 * chair's own seat plus its cushion shift, wherever the walk stopped (it may
 * stop up to 15 canvas units short and still sit) (AO, 10 Dec 2026: Claude
 * sat off its chair). Null when no chair is near.
 */
export function skeldDeskSitPoint(canvasX: number, canvasY: number): readonly [number, number] | null {
  let best = -1;
  let bestDistance = 20;
  SKY_DESK_SEATS.forEach(([seatX, seatZ], index) => {
    const seat = toCanvas(seatX, seatZ);
    const distance = Math.hypot(seat.x - canvasX, seat.y - canvasY);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  if (best < 0 || AU.SKELD_DESK_STANDING[best]) return null;
  const [seatX, seatZ] = SKY_DESK_SEATS[best];
  const [shiftX, shiftZ] = AU.SKELD_DESK_SIT_SHIFT[best] ?? [0, 0];
  return [seatX + shiftX, seatZ + shiftZ];
}

/** The Skeld: true when (x, y) is a station worked standing (no chair). */
export function skeldDeskStandingAt(canvasX: number, canvasY: number): boolean {
  let best = -1;
  let bestDistance = 20;
  SKY_DESK_SEATS.forEach(([seatX, seatZ], index) => {
    const seat = toCanvas(seatX, seatZ);
    const distance = Math.hypot(seat.x - canvasX, seat.y - canvasY);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return best >= 0 && Boolean(AU.SKELD_DESK_STANDING[best]);
}

/** The Skeld: true when the station at canvas (x, y) has a chair to sit on. */
export function skeldDeskSits(canvasX: number, canvasY: number): boolean {
  let best = -1;
  let bestDistance = 20;
  SKY_DESK_SEATS.forEach(([seatX, seatZ], index) => {
    const seat = toCanvas(seatX, seatZ);
    const distance = Math.hypot(seat.x - canvasX, seat.y - canvasY);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return best >= 0 && !AU.SKELD_DESK_STANDING[best];
}

/**
 * The desks the agents' logic sees in Sky Station (drawn by the model, not
 * by the office renderer). Reuses the saved layout's desk ids so the desk
 * each agent was given is kept. A desk_cubicle seats its agent at
 * (x + 40, y - 5) canvas, so the rectangle is put to make that the chair.
 */
export function buildSkyDeskFurniture(deskUids: string[]): FurnitureItem[] {
  return SKY_DESK_SEATS.map(([seatX, seatZ], index): FurnitureItem => {
    const seat = toCanvas(seatX, seatZ);
    return {
      _uid: deskUids[index] ?? `sky_desk_${index}`,
      type: "desk_cubicle",
      x: seat.x - 40,
      y: seat.y + 5,
      w: 40 + DESK_SPAN.x[1] / SCALE,
      h: (DESK_SPAN.z[1] - 0.05) / SCALE,
      facing: 0,
    };
  });
}

/**
 * Places idle agents like to stop at (world x, z): the windmill, the foot of
 * the tower's ladder, the middle of the main island and the east island.
 */
export const SKY_LANDMARKS: Array<{ name: string; at: [number, number] }> = AU.SKELD_LANDMARKS;

/** A spot (canvas) near a random landmark, on walkable ground. */
export function pickSkyLandmarkPoint(): { x: number; y: number } {
  const { at } = SKY_LANDMARKS[Math.floor(Math.random() * SKY_LANDMARKS.length)];
  const jitter = () => (Math.random() - 0.5) * 1.0;
  const spot = toCanvas(at[0] + jitter(), at[1] + jitter());
  const snapped = snapToLoftIsland(spot.x, spot.y);
  // The Skeld: stand where there is room, not against the prop's wall.
  return nudgeToOpenFloor(snapped.x, snapped.y);
}
