"use client";

import { memo } from "react";
import { SkyStationBackdrop } from "@/features/retro-office/scene/skyStation";

/**
 * The office's floor and walls: the Skeld scene (one Blender model, drawn by
 * scene/skyStation.tsx). The classic office floor, Office Pack carpet and the
 * Loft islands were removed with those looks (Dec 2026).
 */
export const FloorAndWalls = memo(function FloorAndWalls({ lite = false }: { lite?: boolean }) {
  return <SkyStationBackdrop lite={lite} />;
});
