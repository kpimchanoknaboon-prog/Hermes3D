import { afterEach, describe, expect, it } from "vitest";

import { CANVAS_H, CANVAS_W, SCALE } from "@/features/retro-office/core/constants";
import { setLoftIslandSafety } from "@/features/retro-office/core/loftIsland";
import { astar } from "@/features/retro-office/core/navigation";

const GRID_CELL = 25;
const COLS = Math.ceil(CANVAS_W / GRID_CELL);
const ROWS = Math.ceil(CANVAS_H / GRID_CELL);
const index = (column: number, row: number) => row * COLS + column;
const center = (column: number, row: number) => ({
  x: column * GRID_CELL + GRID_CELL / 2,
  y: row * GRID_CELL + GRID_CELL / 2,
});

/** An open grid with blocked borders. */
const openGrid = () => {
  const grid = new Uint8Array(COLS * ROWS);
  for (let column = 0; column < COLS; column += 1) {
    grid[index(column, 0)] = 1;
    grid[index(column, ROWS - 1)] = 1;
  }
  for (let row = 0; row < ROWS; row += 1) {
    grid[index(0, row)] = 1;
    grid[index(COLS - 1, row)] = 1;
  }
  return grid;
};

/** Safety data: every cell clear (30 cm) and centred unless changed. */
const safety = () => ({
  offsets: new Array<number>(COLS * ROWS * 2).fill(0),
  clearance: new Array<number>(COLS * ROWS).fill(30),
});

afterEach(() => {
  const { offsets, clearance } = safety();
  setLoftIslandSafety(offsets, clearance);
});

describe("astar wall clearance (the Skeld)", () => {
  it("walks through each cell's point farthest from the walls", () => {
    const { offsets, clearance } = safety();
    offsets[index(5, 10) * 2] = 0.09; // world metres, +x
    setLoftIslandSafety(offsets, clearance);
    const start = center(2, 10);
    const end = center(8, 10);
    const path = astar(start.x, start.y, end.x, end.y, openGrid());
    const through = path.find((point) => Math.floor(point.x / GRID_CELL) === 5);
    expect(through).toBeDefined();
    expect(through!.x).toBeCloseTo(center(5, 10).x + 0.09 / SCALE, 5);
    expect(through!.y).toBeCloseTo(center(5, 10).y, 5);
  });

  it("keeps off cells against a wall when there is room round them", () => {
    const { offsets, clearance } = safety();
    for (let column = 4; column <= 11; column += 1) clearance[index(column, 10)] = 0;
    setLoftIslandSafety(offsets, clearance);
    const start = center(2, 10);
    const end = center(13, 10);
    const path = astar(start.x, start.y, end.x, end.y, openGrid());
    const onWallRow = path.filter((point) => {
      const column = Math.floor(point.x / GRID_CELL);
      const row = Math.floor(point.y / GRID_CELL);
      return row === 10 && column >= 4 && column <= 11;
    });
    expect(path.length).toBeGreaterThan(0);
    expect(onWallRow).toHaveLength(0);
  });

  it("still takes a wall-side cell when it is the only way through", () => {
    const { offsets, clearance } = safety();
    clearance[index(6, 10)] = 0;
    setLoftIslandSafety(offsets, clearance);
    const grid = openGrid();
    // A wall across column 6 with one gap at row 10.
    for (let row = 1; row < ROWS - 1; row += 1) if (row !== 10) grid[index(6, row)] = 1;
    const start = center(3, 10);
    const end = center(9, 10);
    const path = astar(start.x, start.y, end.x, end.y, grid);
    expect(path.length).toBeGreaterThan(0);
    expect(path.some((point) => Math.floor(point.x / GRID_CELL) === 6)).toBe(true);
  });
});
