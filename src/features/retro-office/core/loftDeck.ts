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

/** Islands: their bounding box centre in world x/z, and their width. */
export const LOFT_ISLANDS_CENTER: [number, number] = [-4.2, -6.2];
export const LOFT_ISLANDS_WIDTH = 17;

/** The deck: centre and radius. Keep centre + radius inside ±15.3. */
export const LOFT_DECK_CENTER: [number, number] = [7.4, 7.4];
export const LOFT_DECK_RADIUS = 7.6;

/** Camera looks between the islands and the deck. */
export const LOFT_CAMERA_XZ: [number, number] = [1.6, 0.4];

/** Agents are drawn this much bigger in loft (desks are real size). */
export const LOFT_AGENT_SCALE = 1.5;

/**
 * The gamer desk model (desk, chair, monitors, PC in one), turned so its
 * chair faces south to the monitors. Relative to the chair's centre the desk
 * spans x -1.07..0.76 and z -0.34..0.91 (world units at scale 1).
 */
export const LOFT_DESK_MODEL = {
  url: "/office-assets/models/loft/desk-gamer.glb",
  /** Chair centre in the model's own coordinates (glTF, before turning). */
  chair: [-0.43, 0.36] as [number, number],
};

const DESK_PITCH_X = 2.4;
const DESK_ROW_Z = [-1.9, 0.9];
const DESKS_PER_ROW = 4;

/** Chair centres of the desks (world x, z), row by row, west to east. */
export const LOFT_DESK_SEATS: Array<[number, number]> = DESK_ROW_Z.flatMap((rowZ) =>
  Array.from({ length: DESKS_PER_ROW }, (_, index): [number, number] => [
    LOFT_DECK_CENTER[0] + (index - (DESKS_PER_ROW - 1) / 2) * DESK_PITCH_X,
    LOFT_DECK_CENTER[1] + rowZ,
  ]),
);

/** Decor on the deck: model, centre (world x, z), size of its widest side, turn. */
export type LoftDeckProp = {
  key: string;
  url: string;
  at: [number, number];
  width: number;
  turn: number;
  /** Footprint (world units) blocked for walking. */
  footprint: [number, number];
};

export const LOFT_DECK_PROPS: LoftDeckProp[] = [
  {
    key: "table",
    url: "/office-assets/models/loft/deck-table.glb",
    at: [LOFT_DECK_CENTER[0] - 0.6, LOFT_DECK_CENTER[1] + 4.6],
    width: 2.6,
    turn: 0,
    footprint: [2.6, 2.3],
  },
  {
    key: "arcade",
    url: "/office-assets/models/loft/deck-arcade.glb",
    at: [LOFT_DECK_CENTER[0] + 4.3, LOFT_DECK_CENTER[1] + 3.6],
    width: 1.0,
    turn: -Math.PI / 2,
    footprint: [1.1, 1.1],
  },
  {
    key: "dance",
    url: "/office-assets/models/loft/deck-dance.glb",
    at: [LOFT_DECK_CENTER[0] + 2.4, LOFT_DECK_CENTER[1] + 5.4],
    width: 1.9,
    turn: Math.PI,
    footprint: [1.9, 1.8],
  },
  {
    key: "vending",
    url: "/office-assets/models/loft/deck-vending.glb",
    at: [LOFT_DECK_CENTER[0] - 4.4, LOFT_DECK_CENTER[1] + 3.4],
    width: 1.3,
    turn: Math.PI / 2,
    footprint: [1.3, 1.3],
  },
];

const toCanvas = (worldX: number, worldZ: number) => ({
  x: worldX / SCALE + CANVAS_W / 2,
  y: worldZ / SCALE + CANVAS_H / 2,
});

/**
 * The furniture the agents' logic sees in loft: one desk per chair (reusing
 * the saved layout's desk ids, so the desk each agent was given is kept) and
 * the deck decor as blocked spots. Never drawn by the office renderer.
 *
 * A desk_cubicle seats its agent at (x + 40, y - 5) (canvas): the rectangle
 * is put so that point is the chair, and it covers the desk south of it, to
 * the desk's east end (0.76 past the chair).
 */
export function buildLoftDeckFurniture(deskUids: string[]): FurnitureItem[] {
  const depthCanvas = 0.82 / SCALE;
  const desks = LOFT_DESK_SEATS.map(([seatX, seatZ], index): FurnitureItem => {
    const seat = toCanvas(seatX, seatZ);
    return {
      _uid: deskUids[index] ?? `loft_desk_${index}`,
      type: "desk_cubicle",
      x: seat.x - 40,
      y: seat.y + 5,
      w: 40 + 0.76 / SCALE,
      h: depthCanvas,
      facing: 0,
    };
  });
  const props = LOFT_DECK_PROPS.map((prop): FurnitureItem => {
    const corner = toCanvas(prop.at[0] - prop.footprint[0] / 2, prop.at[1] - prop.footprint[1] / 2);
    return {
      _uid: `loft_deck_${prop.key}`,
      type: "loft_deck_prop",
      x: corner.x,
      y: corner.y,
      w: prop.footprint[0] / SCALE,
      h: prop.footprint[1] / SCALE,
      facing: 0,
    };
  });
  return [...desks, ...props];
}
