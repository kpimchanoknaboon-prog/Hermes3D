/**
 * The office has one look: Among Us' The Skeld (one Blender scene + ground
 * file, layout in core/skeld.ts; every agent is a crewmate). It is built the
 * Sky Station way (core/skyStation.ts, core/skyPlaces.ts) and its agents walk
 * the island navigation, so those modules stay even though the Classic, Pack,
 * Loft and Sky Station looks were removed (Dec 2026).
 */

/**
 * Decor types from the removed looks. Saved layouts may still hold them, so
 * they are dropped when a layout is shown instead of falling back to a table.
 */
export const RETIRED_DECOR_TYPES = new Set([
  "rug_round",
  "fire_extinguisher",
  "cardboard_boxes",
  "coat_rack",
  "file_cabinet",
  "wall_art_a",
  "wall_art_b",
  "wall_art_c",
  "window_blinds",
  "loft_robot",
  "loft_cat_rug",
  "loft_knight",
  "loft_ball",
  "loft_rc_robot",
  "loft_gamepad",
  "loft_pc_tower",
  "loft_hex_shelf",
]);

/** Floor and wall finish for the few plain office meshes still drawn. */
export const OFFICE_SURFACES = { floor: "#e8d5b8", wall: "#e9e4da", perimeterWall: "#e9dfd0" };
