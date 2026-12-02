import { CANVAS_H, CANVAS_W, SCALE } from "@/features/retro-office/core/constants";
import type { FurnitureItem } from "@/features/retro-office/core/types";

/**
 * Loft style work deck (AO, 2 Dec 2026): a big flat round deck floating
 * beside the cloud-station islands, where the team's desks are. The hill
 * tops stay the place to walk about and chat when there is no work.
 *
 * Everything here is in world units (x, z) unless named canvas. The deck's
 * height comes from the islands at run time (it is level with the front hill
 * it joins), so it is not fixed here.
 */

/**
 * The camera looks from the +x +z side, so screen right is about (+0.77, -0.64)
 * in world x/z. The islands sit left, the work deck to their right (AO, 2 Dec
 * 2026: the deck must not hide the front of the islands).
 */

/** Islands: their bounding box centre in world x/z, and their width. */
export const LOFT_ISLANDS_CENTER: [number, number] = [-6.4, 3.6];
export const LOFT_ISLANDS_WIDTH = 17;

/** The deck: centre and radius. Keep centre + radius inside ±15.3. */
export const LOFT_DECK_CENTER: [number, number] = [8.6, -7.8];
/**
 * Radius of the work island's flat top (world units). The island itself is a
 * copy of the cloud station's round hill (hill_2), scaled so its flattened
 * top is this wide; its sloping sides reach a little further out.
 */
export const LOFT_DECK_RADIUS = 5.3;

/** Camera looks between the islands and the deck. */
export const LOFT_CAMERA_XZ: [number, number] = [1.2, -2.0];

/** Agents are drawn this much bigger in loft (desks are real size). */
export const LOFT_AGENT_SCALE = 1.5;

/**
 * The celestial desk (dark wood, gold trim, holographic screen), drawn from primitives.
 * Relative to the chair's centre the desk top spans x DESK_X and z DESK_Z;
 * the chair faces south (+z) to the monitor.
 */
export const LOFT_DESK_SPAN = {
  x: [-0.8, 0.6] as [number, number],
  z: [0.2, 0.85] as [number, number],
};

const DESK_PITCH_X = 2.1;
const DESK_ROW_Z = [-1.7, 0.9];
const DESKS_PER_ROW = 4;

/** Chair centres of the desks (world x, z), row by row, west to east. */
export const LOFT_DESK_SEATS: Array<[number, number]> = DESK_ROW_Z.flatMap((rowZ) =>
  Array.from({ length: DESKS_PER_ROW }, (_, index): [number, number] => [
    LOFT_DECK_CENTER[0] + (index - (DESKS_PER_ROW - 1) / 2) * DESK_PITCH_X,
    LOFT_DECK_CENTER[1] + rowZ,
  ]),
);

/**
 * Star lamp posts round the edge of the work island's top, as angles (radians,
 * world x/z: 0 = +x) at LOFT_LAMP_RING from the centre. The bridge's angle is
 * only known at run time, so a lamp that would stand in the bridge's way is
 * skipped there.
 */
export const LOFT_LAMP_ANGLES = [0.35, 1.6, 2.75, 3.9, 5.1];
export const LOFT_LAMP_RING = LOFT_DECK_RADIUS - 0.45;

const toCanvas = (worldX: number, worldZ: number) => ({
  x: worldX / SCALE + CANVAS_W / 2,
  y: worldZ / SCALE + CANVAS_H / 2,
});

/**
 * The furniture the agents' logic sees in loft: one desk per chair (reusing
 * the saved layout's desk ids, so the desk each agent was given is kept).
 * Never drawn by the office renderer.
 *
 * A desk_cubicle seats its agent at (x + 40, y - 5) (canvas): the rectangle
 * is put so that point is the chair, and it covers the desk south of it, to
 * the desk's east end (0.76 past the chair).
 */
export function buildLoftDeckFurniture(deskUids: string[]): FurnitureItem[] {
  const depthCanvas = (LOFT_DESK_SPAN.z[1] - 0.08) / SCALE;
  const desks = LOFT_DESK_SEATS.map(([seatX, seatZ], index): FurnitureItem => {
    const seat = toCanvas(seatX, seatZ);
    return {
      _uid: deskUids[index] ?? `loft_desk_${index}`,
      type: "desk_cubicle",
      x: seat.x - 40,
      y: seat.y + 5,
      w: 40 + LOFT_DESK_SPAN.x[1] / SCALE,
      h: depthCanvas,
      facing: 0,
    };
  });
  return desks;
}
