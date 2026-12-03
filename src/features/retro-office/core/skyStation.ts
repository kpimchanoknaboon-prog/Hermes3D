import { CANVAS_H, CANVAS_W, SCALE } from "@/features/retro-office/core/constants";
import { snapToLoftIsland } from "@/features/retro-office/core/loftIsland";
import type { FurnitureItem } from "@/features/retro-office/core/types";
import { IS_SKELD_STYLE } from "@/features/retro-office/core/officeStyle";
import * as AU from "@/features/retro-office/core/skeld";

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
export const SKY_STATION_URL = IS_SKELD_STYLE ? AU.SKELD_URL : "/models/sky-station.glb";
export const SKY_STATION_GROUND_URL = IS_SKELD_STYLE
  ? AU.SKELD_GROUND_URL
  : "/models/sky-station-ground.json";
/** Draco decoder files (copied from three/examples/jsm/libs/draco/gltf). */
export const SKY_DRACO_PATH = "/draco/";
/** The cloud station's lavender sky, behind everything. */
export const SKY_BACKDROP_URL = "/office-assets/models/loft/cloud-sky.glb";

/** World x/z centres of the islands (from the Blender scene). */
export const SKY_WORK_ISLAND_CENTER: [number, number] = IS_SKELD_STYLE
  ? AU.SKELD_WORK_CENTER
  : [-6.35, 1.9];
export const SKY_MAIN_ISLAND_CENTER: [number, number] = IS_SKELD_STYLE
  ? AU.SKELD_STORAGE_CENTER
  : [4.3, 2.6];
/** Heights the "work" and "main island" camera shots look at. */
export const SKY_WORK_SHOT_Y = IS_SKELD_STYLE ? AU.SKELD_WORK_SHOT_Y : 0;
export const SKY_MAIN_SHOT_Y = IS_SKELD_STYLE ? AU.SKELD_STORAGE_SHOT_Y : -1.4;
/** Where the overview camera looks: the middle of the whole scene. */
export const SKY_CAMERA_TARGET: [number, number, number] = IS_SKELD_STYLE
  ? AU.SKELD_CAMERA_TARGET
  : [0, -0.6, 0];
export const SKY_OVERVIEW_ZOOM = IS_SKELD_STYLE ? AU.SKELD_OVERVIEW_ZOOM : 25;

/**
 * Chair centres (world x, z) of the 4 desk sets on the work island, in an
 * arc open towards the bridge: two at the back, one forward at each end.
 * Each chair faces +z to its desk (the end desks are turned 14 degrees in
 * the model only). Every chair is reachable on the nav grid, and each chair's
 * nav cell lies outside its desk's (canvas y mod 25 >= 20). Must match the
 * mg_set_* objects in blender/sky-station.blend.
 */
export const SKY_DESK_SEATS: Array<[number, number]> = IS_SKELD_STYLE
  ? AU.SKELD_DESK_SEATS
  : [
      [-8.3, 1.3],
      [-7.2, -0.5],
      [-5.2, -0.5],
      [-4.2, 1.3],
    ];
/** Yaw (radians, about +y) of each desk set in the model. */
export const SKY_DESK_YAW = IS_SKELD_STYLE
  ? AU.SKELD_DESK_YAW
  : [-14, 0, 0, 14].map((deg) => (deg * Math.PI) / 180);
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
export const SKY_LANDMARKS: Array<{ name: string; at: [number, number] }> = IS_SKELD_STYLE
  ? AU.SKELD_LANDMARKS
  : [
      { name: "windmill", at: [6.2, 2.4] },
      { name: "tower", at: [7.8, -2.3] },
      { name: "main island", at: [4.3, 2.6] },
      { name: "east island", at: [8.6, -1.4] },
    ];

/** A spot (canvas) near a random landmark, on walkable ground. */
export function pickSkyLandmarkPoint(): { x: number; y: number } {
  const { at } = SKY_LANDMARKS[Math.floor(Math.random() * SKY_LANDMARKS.length)];
  const jitter = () => (Math.random() - 0.5) * 1.0;
  const spot = toCanvas(at[0] + jitter(), at[1] + jitter());
  return snapToLoftIsland(spot.x, spot.y);
}
