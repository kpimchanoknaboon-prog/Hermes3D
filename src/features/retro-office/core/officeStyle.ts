/**
 * Which look the office uses:
 * - "classic": the original Hermes3D furniture, wood floor and warm walls.
 * - "pack": Office Pack GLB furniture + decor, grey carpet and cool walls.
 *
 * Kept in localStorage; switching reloads the page so every module-level
 * constant (furniture models, floor/wall colours) picks up the new look.
 */
export type OfficeStyle = "classic" | "pack";

const STORAGE_KEY = "hermes3d.officeStyle";

const readStyle = (): OfficeStyle => {
  if (typeof window === "undefined") return "classic";
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "pack" ? "pack" : "classic";
  } catch {
    return "classic";
  }
};

export const OFFICE_STYLE: OfficeStyle = readStyle();
export const IS_PACK_STYLE = OFFICE_STYLE === "pack";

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

/** Floor and wall finish for each look. */
export const OFFICE_SURFACES = IS_PACK_STYLE
  ? { floor: "#6f7182", wall: "#e3e5ea", perimeterWall: "#e3e5ea" }
  : { floor: "#e8d5b8", wall: "#e9e4da", perimeterWall: "#e9dfd0" };
