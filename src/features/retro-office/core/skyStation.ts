import { CANVAS_H, CANVAS_W, SCALE } from "@/features/retro-office/core/constants";
import type { FurnitureItem } from "@/features/retro-office/core/types";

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
 * Credits (Sketchfab, used under their licences):
 * - "Fantasy Handpainted Alchemist Desk" by SamSpam_ (CC BY-SA 4.0),
 *   https://sketchfab.com/3d-models/1b64fe492ab04e368c6a090f227b50e8
 * - "Stylized workplace - table-stool" by mnostva (CC BY 4.0),
 *   https://sketchfab.com/3d-models/9840188c3e214587b97b979a0c5b1263
 */

export const SKY_STATION_URL = "/models/sky-station.glb";
export const SKY_STATION_GROUND_URL = "/models/sky-station-ground.json";
/** Draco decoder files (copied from three/examples/jsm/libs/draco/gltf). */
export const SKY_DRACO_PATH = "/draco/";
/** The cloud station's lavender sky, behind everything. */
export const SKY_BACKDROP_URL = "/office-assets/models/loft/cloud-sky.glb";

/** World x/z centres of the islands (from the Blender scene). */
export const SKY_WORK_ISLAND_CENTER: [number, number] = [-6.35, 1.9];
export const SKY_MAIN_ISLAND_CENTER: [number, number] = [4.3, 2.6];
/** Where the overview camera looks: the middle of the whole scene. */
export const SKY_CAMERA_TARGET: [number, number, number] = [0, -0.6, 0];
export const SKY_OVERVIEW_ZOOM = 25;

/**
 * Chair centres (world x, z) of the 8 desk sets on the work island, rows of
 * 2, 3 and 3. Each chair faces +z to its desk. Laid out so every chair can be
 * reached on the nav grid: a gap between the two back desks, a walkway
 * between the rows and a clear aisle from the bridge (z 2.25 to 2.9).
 * Must match the sky_set_* objects in blender/sky-station.blend.
 */
export const SKY_DESK_SEATS: Array<[number, number]> = [
  [-7.6, -0.9],
  [-5.0, -0.9],
  [-8.3, 0.9],
  [-6.3, 0.9],
  [-4.3, 0.9],
  [-7.7, 3.2],
  [-5.8, 3.2],
  [-3.9, 3.2],
];

/** Desk top relative to its chair (world units): x span and z span. */
const DESK_SPAN = { x: [-0.55, 0.55] as [number, number], z: [0.15, 0.9] as [number, number] };

const toCanvas = (worldX: number, worldZ: number) => ({
  x: worldX / SCALE + CANVAS_W / 2,
  y: worldZ / SCALE + CANVAS_H / 2,
});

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
      h: (DESK_SPAN.z[1] - 0.08) / SCALE,
      facing: 0,
    };
  });
}
