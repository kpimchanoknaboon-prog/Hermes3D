// Fine wall clearance for the Skeld (AO, 6 Dec 2026: "just make them walk
// along the map's corridors"). blender/skeld_clearance.py measures, every
// 15 cm (3 x 3 per 25 px nav cell), how far the floor point is from the
// nearest wall or prop. Paths are found on that fine grid, cost rising near
// walls, so agents walk down the middle of the corridors and round corners
// instead of along the walls.

import { SCALE } from "@/features/retro-office/core/constants";

const NAV_CELL = 25;
/** Fine points per nav cell along each axis. */
const SUB = 3;
const FINE_PX = NAV_CELL / SUB;
/** A body needs this much room (m) to stand on a fine point at all. */
const MIN_CLEARANCE = 0.12;
/** Clearance (m) at which a point counts as the open middle of a corridor. */
const COMFORT = 0.45;
/** How strongly paths are pulled away from walls. */
const WALL_WEIGHT = 6;
/** Shortcuts between path points keep at least this much room (m). */
const SHORTCUT_ROOM = 0.3;

let size = 0;
let clearance: Float32Array | null = null;

export type FineClearanceFile = { size: number; c: number[] };

export function setSkeldFineClearance(file: FineClearanceFile | null) {
  if (!file || !Array.isArray(file.c) || file.c.length !== file.size * file.size) {
    size = 0;
    clearance = null;
    return;
  }
  size = file.size;
  clearance = Float32Array.from(file.c, (value) => value / 100);
}

export const hasSkeldFineClearance = () => clearance !== null;

const fineIndexAt = (x: number, y: number) => {
  const column = Math.floor(x / FINE_PX);
  const row = Math.floor(y / FINE_PX);
  if (column < 0 || row < 0 || column >= size || row >= size) return -1;
  return row * size + column;
};

/** Room (m) round a canvas point, 0 off the floor; null without data. */
export function getSkeldClearanceAt(x: number, y: number): number | null {
  if (!clearance) return null;
  const index = fineIndexAt(x, y);
  return index < 0 ? 0 : clearance[index];
}

const fineCenter = (index: number) => ({
  x: (index % size) * FINE_PX + FINE_PX / 2,
  y: Math.floor(index / size) * FINE_PX + FINE_PX / 2,
});

/**
 * The open floor nearest (x, y) with at least `want` metres of room, within
 * `radiusM`: for spots agents walk to and stand at (roaming, landmarks), so
 * they do not end a walk pressed against a wall. Unchanged without data.
 */
export function nudgeToOpenFloor(
  x: number,
  y: number,
  want = 0.3,
  radiusM = 0.7,
): { x: number; y: number } {
  if (!clearance) return { x, y };
  const here = getSkeldClearanceAt(x, y) ?? 0;
  if (here >= want) return { x, y };
  const reach = Math.ceil(radiusM / SCALE / FINE_PX);
  const c0 = Math.floor(x / FINE_PX);
  const r0 = Math.floor(y / FINE_PX);
  let best: { x: number; y: number } | null = null;
  let bestScore = -Infinity;
  for (let row = r0 - reach; row <= r0 + reach; row += 1) {
    for (let column = c0 - reach; column <= c0 + reach; column += 1) {
      if (column < 0 || row < 0 || column >= size || row >= size) continue;
      const room = clearance[row * size + column];
      if (room < MIN_CLEARANCE) continue;
      const point = fineCenter(row * size + column);
      const away = Math.hypot(point.x - x, point.y - y) * SCALE;
      if (away > radiusM) continue;
      // Enough room first, then as close to the asked spot as possible.
      const score = Math.min(room, want) * 10 - away;
      if (score > bestScore) {
        bestScore = score;
        best = point;
      }
    }
  }
  return best ?? { x, y };
}

const stepCost = (room: number) => {
  const tight = Math.max(0, (COMFORT - room) / COMFORT);
  return 1 + WALL_WEIGHT * tight * tight;
};

/**
 * A path on the fine grid from (sx, sy) to (ex, ey), cells blocked in the
 * 25 px nav grid excluded. Null when there is no fine data or no route (the
 * caller then uses the nav-cell path).
 */
export function findSkeldFinePath(
  sx: number,
  sy: number,
  ex: number,
  ey: number,
  navGrid: Uint8Array,
  navCols: number,
): { x: number; y: number }[] | null {
  if (!clearance) return null;
  const room = clearance;
  const total = size * size;
  const open = (index: number) => {
    if (room[index] < MIN_CLEARANCE) return false;
    const column = Math.floor((index % size) / SUB);
    const row = Math.floor(Math.floor(index / size) / SUB);
    return navGrid[row * navCols + column] === 0;
  };
  const nearestOpen = (x: number, y: number) => {
    const c0 = Math.floor(x / FINE_PX);
    const r0 = Math.floor(y / FINE_PX);
    for (let distance = 0; distance < 12; distance += 1) {
      let best = -1;
      let bestDistance = Infinity;
      for (let row = r0 - distance; row <= r0 + distance; row += 1) {
        for (let column = c0 - distance; column <= c0 + distance; column += 1) {
          if (Math.max(Math.abs(row - r0), Math.abs(column - c0)) !== distance) continue;
          if (column < 0 || row < 0 || column >= size || row >= size) continue;
          const index = row * size + column;
          if (!open(index)) continue;
          const center = fineCenter(index);
          const away = Math.hypot(center.x - x, center.y - y);
          if (away < bestDistance) {
            bestDistance = away;
            best = index;
          }
        }
      }
      if (best >= 0) return best;
    }
    return -1;
  };
  const start = nearestOpen(sx, sy);
  const end = nearestOpen(ex, ey);
  if (start < 0 || end < 0) return null;
  if (start === end) return [{ x: ex, y: ey }];

  const g = new Float32Array(total).fill(Infinity);
  const parent = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const heap: number[] = [];
  const score = new Float32Array(total);
  const push = (index: number) => {
    heap.push(index);
    let i = heap.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (score[heap[p]] <= score[index]) break;
      heap[i] = heap[p];
      i = p;
    }
    heap[i] = index;
  };
  const pop = () => {
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length > 0) {
      let i = 0;
      while (true) {
        const l = i * 2 + 1;
        if (l >= heap.length) break;
        const r = l + 1;
        const m = r < heap.length && score[heap[r]] < score[heap[l]] ? r : l;
        if (score[heap[m]] >= score[last]) break;
        heap[i] = heap[m];
        i = m;
      }
      heap[i] = last;
    }
    return top;
  };
  const endColumn = end % size;
  const endRow = Math.floor(end / size);
  const h = (index: number) => Math.hypot((index % size) - endColumn, Math.floor(index / size) - endRow);
  g[start] = 0;
  score[start] = h(start);
  push(start);
  let found = false;
  while (heap.length > 0) {
    const current = pop();
    if (closed[current]) continue;
    if (current === end) {
      found = true;
      break;
    }
    closed[current] = 1;
    const column = current % size;
    const row = Math.floor(current / size);
    for (let dr = -1; dr <= 1; dr += 1) {
      for (let dc = -1; dc <= 1; dc += 1) {
        if (!dr && !dc) continue;
        const nc = column + dc;
        const nr = row + dr;
        if (nc < 0 || nr < 0 || nc >= size || nr >= size) continue;
        const next = nr * size + nc;
        if (closed[next] || !open(next)) continue;
        if (dr && dc && (!open(row * size + nc) || !open(nr * size + column))) continue;
        const cost = g[current] + (dr && dc ? Math.SQRT2 : 1) * stepCost(room[next]);
        if (cost < g[next]) {
          g[next] = cost;
          parent[next] = current;
          score[next] = cost + h(next);
          push(next);
        }
      }
    }
  }
  if (!found) return null;
  const nodes: number[] = [];
  for (let node = end; node !== -1; node = parent[node]) nodes.push(node);
  nodes.reverse();

  // Straighten: from each kept point jump to the farthest later point whose
  // straight line keeps as much room as the path itself had (up to
  // SHORTCUT_ROOM), so walks are smooth but still down the middle.
  const lineKeepsRoom = (a: { x: number; y: number }, b: { x: number; y: number }, need: number) => {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const samples = Math.max(1, Math.ceil(length / (FINE_PX / 2)));
    for (let s = 1; s < samples; s += 1) {
      const x = a.x + ((b.x - a.x) * s) / samples;
      const y = a.y + ((b.y - a.y) * s) / samples;
      const index = fineIndexAt(x, y);
      if (index < 0 || !open(index) || room[index] < need) return false;
    }
    return true;
  };
  const points = nodes.map(fineCenter);
  const kept: { x: number; y: number }[] = [];
  let from = 0;
  while (from < points.length - 1) {
    let best = from + 1;
    let pathRoom = Infinity;
    for (let to = from + 1; to < points.length && to <= from + 60; to += 1) {
      pathRoom = Math.min(pathRoom, room[nodes[to]]);
      const need = Math.min(SHORTCUT_ROOM, pathRoom) - 0.02;
      if (lineKeepsRoom(points[from], points[to], need)) best = to;
    }
    kept.push(points[best]);
    from = best;
  }
  // The walk ends at the exact spot asked for (a seat, a console...).
  if (kept.length > 0) kept[kept.length - 1] = { x: ex, y: ey };
  else kept.push({ x: ex, y: ey });
  return kept;
}

/**
 * True when nothing stands between a and b (every point on the line has at
 * least `minRoom` metres of floor round it): the two can see each other.
 * Always true without data.
 */
export function hasOpenLine(
  a: { x: number; y: number },
  b: { x: number; y: number },
  minRoom = 0.12,
): boolean {
  if (!clearance) return true;
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const samples = Math.max(1, Math.ceil(length / (FINE_PX / 2)));
  for (let s = 0; s <= samples; s += 1) {
    const index = fineIndexAt(a.x + ((b.x - a.x) * s) / samples, a.y + ((b.y - a.y) * s) / samples);
    if (index < 0 || clearance[index] < minRoom) return false;
  }
  return true;
}
