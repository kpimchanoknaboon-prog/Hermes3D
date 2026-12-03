/**
 * Which look the office uses:
 * - "classic": the original Hermes3D furniture, wood floor and warm walls.
 * - "pack": Office Pack GLB furniture + decor, grey carpet and cool walls.
 * - "loft": pastry-shop shell (walls/floor GLB), black furniture, snow + planet.
 * - "sky": Sky Station, one Blender scene (scene/skyStation.tsx), kept apart from Loft.
 * - "skeld": Among Us' The Skeld (AO, 3 Dec 2026, in place of the Batcave),
 *   built exactly like Sky Station (one Blender scene + ground file) with its
 *   own layout in core/skeld.ts; every agent is a crewmate.
 *
 * Kept in localStorage; switching reloads the page so every module-level
 * constant (furniture models, floor/wall colours) picks up the new look.
 */
export type OfficeStyle = "classic" | "pack" | "loft" | "sky" | "skeld";

const STORAGE_KEY = "hermes3d.officeStyle";

const readStyle = (): OfficeStyle => {
  if (typeof window === "undefined") return "classic";
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    // Pack and Loft were taken out of the menu (AO, 3 Dec 2026): anyone still
    // on them lands in Sky Station.
    // The Batcave was replaced by the Skeld (AO, 3 Dec 2026).
    if (stored === "skeld" || stored === "batcave") return "skeld";
    return stored === "pack" || stored === "loft" || stored === "sky" ? "sky" : "classic";
  } catch {
    return "classic";
  }
};

export const OFFICE_STYLE: OfficeStyle = readStyle();
export const IS_PACK_STYLE = OFFICE_STYLE === "pack";
export const IS_LOFT_STYLE = OFFICE_STYLE === "loft";
export const IS_SKELD_STYLE = OFFICE_STYLE === "skeld";
/**
 * Scenes built the Sky Station way (Sky Station and the Skeld): one Blender
 * model, its ground file, desks, places and camera shots. Which scene's
 * numbers are used is picked in core/skyStation.ts and core/skyPlaces.ts.
 */
export const IS_SKY_STYLE = OFFICE_STYLE === "sky" || IS_SKELD_STYLE;
/**
 * Styles where the agents live on floating islands instead of an office floor
 * (Loft and Sky Station): the island walking, desks, huddles and camera shots.
 */
export const IS_ISLAND_STYLE = IS_LOFT_STYLE || IS_SKY_STYLE;

/** Order the style button cycles through. */
export const NEXT_OFFICE_STYLE: Record<OfficeStyle, OfficeStyle> = {
  classic: "sky",
  pack: "sky",
  loft: "sky",
  sky: "skeld",
  skeld: "classic",
};

export const OFFICE_STYLE_LABEL: Record<OfficeStyle, string> = {
  classic: "Classic",
  pack: "Pack",
  loft: "Loft",
  sky: "Sky Station",
  skeld: "Among Us",
};

/** Styles offered in the top bar, in order. */
export const OFFICE_STYLES: OfficeStyle[] = ["classic", "sky", "skeld"];

export const setOfficeStyle = (style: OfficeStyle) => {
  try {
    window.localStorage.setItem(STORAGE_KEY, style);
  } catch {
    // Storage blocked: nothing to persist, reload would show the same look.
    return;
  }
  window.location.reload();
};

/** Decor that only exists in the Office Pack look. */
export const PACK_ONLY_DECOR_TYPES = new Set([
  "rug_round",
  "fire_extinguisher",
  "cardboard_boxes",
  "coat_rack",
  "file_cabinet",
  "wall_art_a",
  "wall_art_b",
  "wall_art_c",
  "window_blinds",
]);

/**
 * Retired Loft decor (gamer-room props, 2 Dec 2026): removed from any saved
 * layout so it does not fall back to a table model.
 */
export const LOFT_ONLY_DECOR_TYPES = new Set([
  "loft_robot",
  "loft_cat_rug",
  "loft_knight",
  "loft_ball",
  "loft_rc_robot",
  "loft_gamepad",
  "loft_pc_tower",
  "loft_hex_shelf",
]);

/** Floor and wall finish for each look. */
export const OFFICE_SURFACES = IS_PACK_STYLE
  ? { floor: "#6f7182", wall: "#e3e5ea", perimeterWall: "#e3e5ea" }
  : IS_LOFT_STYLE
    ? { floor: "#9a6a44", wall: "#d9d6d2", perimeterWall: "#d9d6d2" }
    : { floor: "#e8d5b8", wall: "#e9e4da", perimeterWall: "#e9dfd0" };
