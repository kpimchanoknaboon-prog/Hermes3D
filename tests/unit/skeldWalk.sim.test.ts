// Walks agents round the real Skeld ground and counts how often a body comes
// close to a wall (room measured by blender/skeld_clearance.py).
import fs from "node:fs";
import { expect, it } from "vitest";
import { SCALE } from "@/features/retro-office/core/constants";
import {
  pickLoftRoamPoint,
  setLoftIslandGround, setLoftIslandSafety,
} from "@/features/retro-office/core/loftIsland";
import { astar, buildNavGrid } from "@/features/retro-office/core/navigation";
import { pickSkyLandmarkPoint } from "@/features/retro-office/core/skyStation";
import { setSkeldFineClearance } from "@/features/retro-office/core/skeldClearance";

it("Skeld walkers keep off the walls (real ground, 200 walks)", () => {
  const ground = JSON.parse(fs.readFileSync("public/models/skeld-ground.json", "utf8"));
  const heights = Float32Array.from(ground.h, (v: number | null) => (v === null ? NaN : v));
  setLoftIslandGround(heights, Uint8Array.from(ground.k), []);
  setLoftIslandSafety(ground.o, ground.c);
  const fineFile = JSON.parse(fs.readFileSync("public/models/skeld-clear.json", "utf8"));
  setSkeldFineClearance(fineFile);
  const trueRoom = (x: number, y: number) => {
    const c = Math.floor((x * 3) / 25), r = Math.floor((y * 3) / 25);
    return c < 0 || r < 0 || c >= fineFile.size || r >= fineFile.size ? 0 : fineFile.c[r * fineFile.size + c] / 100;
  };
  const grid = buildNavGrid([]);
  let seed = 7;
  Math.random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  let sumRoom = 0, steps = 0, close = 0, veryClose = 0, endClose = 0, routes = 0, fails = 0, len = 0;
  let pos = pickLoftRoamPoint(700, 700)!;
  const t0 = performance.now();
  for (let i = 0; i < 200; i++) {
    const target = Math.random() < 0.5 ? pickSkyLandmarkPoint() : pickLoftRoamPoint(pos.x, pos.y)!;
    const path = astar(pos.x, pos.y, target.x, target.y, grid);
    if (!path.length) { fails++; pos = target; continue; }
    routes++;
    let p = { ...pos };
    for (const wp of path) {
      const d = Math.hypot(wp.x - p.x, wp.y - p.y);
      const n = Math.max(1, Math.ceil(d / 2));
      for (let s = 1; s <= n; s++) {
        const x = p.x + ((wp.x - p.x) * s) / n, y = p.y + ((wp.y - p.y) * s) / n;
        const w = trueRoom(x, y);
        steps++; if (w < 0.35) close++; if (w < 0.25) veryClose++; sumRoom += w;
      }
      len += d; p = wp;
    }
    if (trueRoom(p.x, p.y) < 0.25) endClose++;
    pos = p;
  }
  const report = ({ routes, fails, steps, closePct: +(100 * close / steps).toFixed(1),
    veryClosePct: +(100 * veryClose / steps).toFixed(1), endClosePct: +(100 * endClose / routes).toFixed(1),
    avgRoomCm: Math.round(100 * sumRoom / steps), msPerPath: +((performance.now() - t0) / 200).toFixed(2), avgLenM: +((len / routes) * SCALE).toFixed(2) });
  console.log(JSON.stringify(report));
  expect(report.fails).toBe(0);
  expect(report.veryClosePct).toBeLessThan(1); // under 25 cm of room
  expect(report.endClosePct).toBe(0);
});
