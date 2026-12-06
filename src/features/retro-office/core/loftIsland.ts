import { CANVAS_H, CANVAS_W, SCALE } from "@/features/retro-office/core/constants";
import { hasSkeldFineClearance, nudgeToOpenFloor } from "@/features/retro-office/core/skeldClearance";

/**
 * Loft style: the agents live on the floating islands of the "cloud station"
 * model instead of an office floor (AO, 2 Dec 2026).
 *
 * The island model rays its hill tops once it has loaded (see
 * LoftCloudIslands in scene/environment.tsx) and hands the result here as one
 * ground height per nav cell, NaN where there is no walkable hill top. This
 * module turns that into:
 *  - a walkable mask the nav grid uses (cliff edges and ledges removed),
 *  - connected areas (one per hill), so roaming stays on reachable ground,
 *  - a ground height lookup for drawing agents on the surface.
 */

export const ISLAND_CELL = 25; // same cell as the nav grid
export const ISLAND_COLS = Math.ceil(CANVAS_W / ISLAND_CELL);
export const ISLAND_ROWS = Math.ceil(CANVAS_H / ISLAND_CELL);

/** Height change (world units) between neighbouring cells still walked over. */
const MAX_STEP = 0.55;
/** Bridges may be ramps: a little steeper step allowed on bridge cells. */
const MAX_STEP_BRIDGE = 0.75;
/** Areas smaller than this many cells are ignored (bits of roof, ledges). */
const MIN_AREA_CELLS = 6;

let heights: Float32Array | null = null; // raw ray heights, NaN = no hill
let cellKinds: Uint8Array | null = null; // 1 = hill top, 2 = work island / bridge
let walkable: Uint8Array | null = null; // 1 = agent may stand here
let areaOf: Int32Array | null = null; // area id per cell, -1 = none
let areas: number[][] = []; // cell indices per area, largest first
let hillCellsOfArea: number[][] = []; // the hill-top cells of each area (not deck)
let version = 0;
// Wall clearance (the Skeld, AO 6 Dec 2026): per cell, the point inside it
// farthest from walls and props (canvas offset from the centre) and how far
// that point is from them (world units). Measured in Blender with the
// ground; null when the ground file has none.
let safeOffsets: Float32Array | null = null;
let clearances: Float32Array | null = null;
/** Clearance at which a body (0.15 wide each side, its pack 0.22 behind) is clear of walls. */
const WALL_COMFORT = 0.25;
/** Extra path cost (in cells) of a cell right against a wall. */
const WALL_PENALTY = 3;

const cellIndex = (column: number, row: number) => row * ISLAND_COLS + column;
const cellCenter = (index: number) => ({
  x: (index % ISLAND_COLS) * ISLAND_CELL + ISLAND_CELL / 2,
  y: Math.floor(index / ISLAND_COLS) * ISLAND_CELL + ISLAND_CELL / 2,
});
/** Where an agent stands in a cell: its point farthest from the walls. */
const cellPoint = (index: number) => {
  const center = cellCenter(index);
  if (!safeOffsets) return center;
  return { x: center.x + safeOffsets[index * 2], y: center.y + safeOffsets[index * 2 + 1] };
};
const toCell = (x: number, y: number) => ({
  c: Math.min(ISLAND_COLS - 1, Math.max(0, Math.floor(x / ISLAND_CELL))),
  r: Math.min(ISLAND_ROWS - 1, Math.max(0, Math.floor(y / ISLAND_CELL))),
});
const NEIGHBOURS: Array<[number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

/**
 * rawHeights: ground height per nav cell (NaN = none).
 * kinds: 1 = hill top, 2 = work deck or bridge.
 */
export function setLoftIslandGround(
  rawHeights: Float32Array,
  kinds?: Uint8Array,
  /** Cells to keep clear (equipment standing on the ground). */
  blocked?: number[],
) {
  const total = ISLAND_COLS * ISLAND_ROWS;
  const mask = new Uint8Array(total);
  // A cell is walkable when it and its 4 neighbours are hill top at about the
  // same height: that keeps a body's width off cliff edges and ledges.
  for (let row = 1; row < ISLAND_ROWS - 1; row += 1) {
    for (let column = 1; column < ISLAND_COLS - 1; column += 1) {
      const index = cellIndex(column, row);
      const height = rawHeights[index];
      if (Number.isNaN(height)) continue;
      const kind = kinds?.[index] ?? 1;
      // Walkways and bridges have rails: no need to keep off their edges.
      if (kind >= 3) {
        mask[index] = 1;
        continue;
      }
      const step = kind >= 2 ? MAX_STEP_BRIDGE : MAX_STEP;
      let ok = true;
      for (const [dc, dr] of NEIGHBOURS) {
        const other = rawHeights[cellIndex(column + dc, row + dr)];
        if (Number.isNaN(other) || Math.abs(other - height) > step) {
          ok = false;
          break;
        }
      }
      if (ok) mask[index] = 1;
    }
  }
  for (const index of blocked ?? []) mask[index] = 0;
  // Connected areas over walkable cells with small height steps.
  const ids = new Int32Array(total).fill(-1);
  const found: number[][] = [];
  for (let start = 0; start < total; start += 1) {
    if (!mask[start] || ids[start] !== -1) continue;
    const id = found.length;
    const cells: number[] = [];
    const stack = [start];
    ids[start] = id;
    while (stack.length) {
      const index = stack.pop()!;
      cells.push(index);
      const column = index % ISLAND_COLS;
      const row = Math.floor(index / ISLAND_COLS);
      for (const [dc, dr] of NEIGHBOURS) {
        const nc = column + dc;
        const nr = row + dr;
        if (nc < 0 || nr < 0 || nc >= ISLAND_COLS || nr >= ISLAND_ROWS) continue;
        const next = cellIndex(nc, nr);
        if (!mask[next] || ids[next] !== -1) continue;
        const linkStep =
          kinds && (kinds[next] >= 2 || kinds[index] >= 2) ? MAX_STEP_BRIDGE : MAX_STEP;
        if (Math.abs(rawHeights[next] - rawHeights[index]) > linkStep) continue;
        ids[next] = id;
        stack.push(next);
      }
    }
    found.push(cells);
  }
  // Drop specks; keep the rest, largest first.
  const kept = found.filter((cells) => cells.length >= MIN_AREA_CELLS);
  kept.sort((a, b) => b.length - a.length);
  const finalIds = new Int32Array(total).fill(-1);
  const finalMask = new Uint8Array(total);
  kept.forEach((cells, id) => {
    for (const index of cells) {
      finalIds[index] = id;
      finalMask[index] = 1;
    }
  });
  heights = rawHeights;
  cellKinds = kinds ?? null;
  walkable = finalMask;
  areaOf = finalIds;
  areas = kept;
  hillCellsOfArea = kept.map((cells) =>
    cells.filter((index) => !kinds || kinds[index] === 1 || kinds[index] === 3),
  );
  version += 1;
  // Debug peek: `window.__loftNav` in the console.
  (globalThis as { __loftNav?: unknown }).__loftNav = getLoftNavInfo();
  // `window.__loftDump()`: the grid as text (. none, x ground not walkable,
  // a-z walkable area, upper case = hill top).
  (globalThis as { __loftDump?: () => string }).__loftDump = () => {
    const lines: string[] = [];
    for (let row = 0; row < ISLAND_ROWS; row += 1) {
      let line = "";
      for (let column = 0; column < ISLAND_COLS; column += 1) {
        const index = cellIndex(column, row);
        if (finalIds[index] >= 0) {
          const letter = String.fromCharCode(97 + (finalIds[index] % 26));
          const hill = kinds && (kinds[index] === 1 || kinds[index] === 3);
          line += hill ? letter.toUpperCase() : letter;
        } else line += Number.isNaN(rawHeights[index]) ? "." : "x";
      }
      if (/[^.]/.test(line)) lines.push(`${String(row).padStart(2)} ${line}`);
    }
    return lines.join(String.fromCharCode(10));
  };
}

/**
 * Wall clearance from the ground file: o = world (dx, dz) per cell to its
 * point farthest from walls, c = that point's clearance in centimetres.
 */
export function setLoftIslandSafety(offsets: number[], clearanceCm: number[]) {
  const total = ISLAND_COLS * ISLAND_ROWS;
  if (offsets.length !== total * 2 || clearanceCm.length !== total) return;
  safeOffsets = Float32Array.from(offsets, (value) => value / SCALE);
  clearances = Float32Array.from(clearanceCm, (value) => value / 100);
  version += 1;
}

/** The canvas point an agent walks through in a nav cell (away from walls). */
export const getLoftCellWaypoint = (column: number, row: number) =>
  cellPoint(cellIndex(column, row));

/** Extra A* cost of stepping onto a cell close to a wall (0 when clear). */
export const getLoftWallPenalty = (column: number, row: number): number => {
  if (!clearances) return 0;
  const clearance = clearances[cellIndex(column, row)];
  return clearance >= WALL_COMFORT ? 0 : ((WALL_COMFORT - clearance) / WALL_COMFORT) * WALL_PENALTY;
};

export const isLoftIslandReady = () => walkable !== null;
export const getLoftIslandVersion = () => version;
export const getLoftIslandAreaCount = () => areas.length;

/** True when the nav cell is walkable island ground (false until loaded). */
export const isLoftIslandCellWalkable = (column: number, row: number) =>
  walkable !== null &&
  column >= 0 &&
  row >= 0 &&
  column < ISLAND_COLS &&
  row < ISLAND_ROWS &&
  walkable[cellIndex(column, row)] === 1;

/** Nearest walkable cell index to a canvas point, or -1 before loading. */
const nearestWalkableIndex = (x: number, y: number): number => {
  if (!walkable) return -1;
  const { c, r } = toCell(x, y);
  if (walkable[cellIndex(c, r)]) return cellIndex(c, r);
  const maxRing = Math.max(ISLAND_COLS, ISLAND_ROWS);
  for (let ring = 1; ring < maxRing; ring += 1) {
    let best = -1;
    let bestDistance = Infinity;
    for (let dr = -ring; dr <= ring; dr += 1) {
      for (let dc = -ring; dc <= ring; dc += 1) {
        if (Math.abs(dr) !== ring && Math.abs(dc) !== ring) continue;
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= ISLAND_COLS || nr >= ISLAND_ROWS) continue;
        const index = cellIndex(nc, nr);
        if (!walkable[index]) continue;
        const distance = dc * dc + dr * dr;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = index;
        }
      }
    }
    if (best !== -1) return best;
  }
  return -1;
};

/** The canvas point moved onto the nearest walkable island cell. */
export function snapToLoftIsland(x: number, y: number): { x: number; y: number } {
  const index = nearestWalkableIndex(x, y);
  if (index === -1) return { x, y };
  if (walkable && walkable[cellIndex(toCell(x, y).c, toCell(x, y).r)]) return { x, y };
  return cellPoint(index);
}

/**
 * World Y of the island ground under a canvas point: the walkable cell's
 * height, or the nearest walkable one's when the point is off the hills.
 */
export function getLoftGroundY(x: number, y: number): number {
  if (!heights || !walkable) return 0;
  const { c, r } = toCell(x, y);
  const here = cellIndex(c, r);
  if (!walkable[here]) {
    const index = nearestWalkableIndex(x, y);
    return index === -1 ? 0 : heights[index];
  }
  // Blend the four nearest cell centres (on the same level) so agents glide
  // down a bridge's sag instead of stepping cell by cell.
  const base = heights[here];
  const fx = x / ISLAND_CELL - 0.5;
  const fy = y / ISLAND_CELL - 0.5;
  const c0 = Math.floor(fx);
  const r0 = Math.floor(fy);
  const tx = fx - c0;
  const ty = fy - r0;
  let sum = 0;
  let weights = 0;
  for (const [dc, dr] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
    const column = c0 + dc;
    const row = r0 + dr;
    if (column < 0 || row < 0 || column >= ISLAND_COLS || row >= ISLAND_ROWS) continue;
    const index = cellIndex(column, row);
    if (!walkable[index] || Math.abs(heights[index] - base) > 0.8) continue;
    const weight = (dc ? tx : 1 - tx) * (dr ? ty : 1 - ty);
    sum += heights[index] * weight;
    weights += weight;
  }
  return weights > 0.001 ? sum / weights : base;
}

const randomCellOf = (cells: number[]) => {
  // Spots well clear of the walls when there are any: a few tries.
  let index = cells[Math.floor(Math.random() * cells.length)];
  for (let attempt = 0; clearances && attempt < 8 && clearances[index] < WALL_COMFORT; attempt += 1) {
    index = cells[Math.floor(Math.random() * cells.length)];
  }
  const point = cellPoint(index);
  if (hasSkeldFineClearance()) {
    // The Skeld: a spot with room round it, not pressed against a wall.
    return nudgeToOpenFloor(
      point.x + (Math.random() - 0.5) * ISLAND_CELL * 0.6,
      point.y + (Math.random() - 0.5) * ISLAND_CELL * 0.6,
    );
  }
  // A little jitter inside the cell so agents do not line up on a grid,
  // only where there is room for it.
  const room = clearances ? Math.min(1, Math.max(0, (clearances[index] - 0.2) / 0.1)) : 1;
  return {
    x: point.x + (Math.random() - 0.5) * ISLAND_CELL * 0.5 * room,
    y: point.y + (Math.random() - 0.5) * ISLAND_CELL * 0.5 * room,
  };
};

/**
 * A random spot reachable from (x, y): on a hill top when the area has one
 * (free time is spent on the hills), so A* can always get there.
 */
export function pickLoftRoamPoint(x: number, y: number): { x: number; y: number } | null {
  if (!areaOf || areas.length === 0) return null;
  const index = nearestWalkableIndex(x, y);
  const area = index === -1 || areaOf[index] < 0 ? 0 : areaOf[index];
  const hills = hillCellsOfArea[area];
  return randomCellOf(hills.length > 0 ? hills : areas[area]);
}

/**
 * Spawn spots: on the largest area (the deck and the hills joined to it by
 * bridges), so every agent can reach the desks.
 */
export function pickLoftSpawnPoint(): { x: number; y: number } | null {
  if (areas.length === 0) return null;
  const hills = hillCellsOfArea[0];
  return randomCellOf(hills.length > 0 ? hills : areas[0]);
}

/** True when the canvas point stands on walkable island ground. */
export function isLoftPointWalkable(x: number, y: number): boolean {
  if (!walkable) return false;
  const { c, r } = toCell(x, y);
  return isLoftIslandCellWalkable(c, r);
}

/** True when the canvas point is on a walkable hill top (not the work island or a bridge). */
export function isLoftHillPoint(x: number, y: number): boolean {
  if (!isLoftPointWalkable(x, y)) return false;
  if (!cellKinds) return true;
  const { c, r } = toCell(x, y);
  const kind = cellKinds[cellIndex(c, r)];
  return kind === 1 || kind === 3;
}

/** A random walkable hill-top point, anywhere on the connected islands. */
export function pickLoftHillPoint(): { x: number; y: number } | null {
  if (areas.length === 0) return null;
  const hills = hillCellsOfArea[0];
  return hills.length > 0 ? randomCellOf(hills) : null;
}

/** Debug summary of the walkable ground: area sizes (cells), largest first. */
export function getLoftNavInfo() {
  return {
    ready: walkable !== null,
    areas: areas.map((cells, index) => ({
      cells: cells.length,
      hillCells: hillCellsOfArea[index]?.length ?? 0,
    })),
  };
}
