/**
 * Batcave style (AO, 3 Dec 2026): built the same way as Sky Station, so all
 * the Sky Station machinery (desks, desk magic, places, landmarks, camera
 * shots, agent cards) runs on it. Only the numbers differ; they live here and
 * core/skyStation.ts + core/skyPlaces.ts pick them when the style is on.
 *
 * Model: "The Batcave" by CinekR9, Sketchfab
 * (https://sketchfab.com/3d-models/the-batcave-ceeb7879424b48b1bb9678ff68ef4d00),
 * CC-BY-4.0. Reduced in blender/batcave.blend (2.2M -> 174k triangles,
 * textures 1024, glass without transmission), scaled x2 and exported as
 * public/models/batcave.glb (Draco + WebP), in world units at the origin.
 * The 4 desk sets are Sky Station's magical desks recoloured black and gold
 * (objects bc_set_*). The walkable ground (platforms, stairs, bridges and the
 * car turntable; one connected area) is rayed in Blender and shipped as
 * batcave-ground.json, like sky-station-ground.json.
 *
 * Every number is world x/z (three.js: x right, z towards the camera).
 */

type World = [number, number];

export const BATCAVE_URL = "/models/batcave.glb";
export const BATCAVE_GROUND_URL = "/models/batcave-ground.json";

/** The batcomputer platform (desks) and the car turntable. */
export const BATCAVE_WORK_CENTER: World = [-2.7, 0.2];
export const BATCAVE_TURNTABLE_CENTER: World = [5.56, -2.83];
/** Heights for the camera shots of those two. */
export const BATCAVE_WORK_SHOT_Y = -0.8;
export const BATCAVE_TURNTABLE_SHOT_Y = -2.2;
export const BATCAVE_CAMERA_TARGET: [number, number, number] = [0, -1.6, 0];
export const BATCAVE_OVERVIEW_ZOOM = 34;

/**
 * Chairs of the 4 desk sets, in a row in front of the batcomputer, desks
 * towards the camera (yaw 0). Must match bc_set_*_chair in batcave.blend.
 * Each chair cell is walkable and canvas y mod 25 >= 20 (outside its desk).
 */
export const BATCAVE_DESK_SEATS: World[] = [
  [-4.3, 0.42],
  [-3.25, 0.42],
  [-2.2, 0.42],
  [-1.15, 0.42],
];
export const BATCAVE_DESK_YAW = [0, 0, 0, 0];

export const BATCAVE_LANDMARKS: Array<{ name: string; at: World }> = [
  { name: "batcomputer", at: [-2.6, -0.1] },
  { name: "batmobile", at: [5.6, 0.6] },
  { name: "lower deck", at: [-1.8, 4.0] },
  { name: "bridge", at: [-5.5, 3.4] },
];

/** Where each Hermes3D function lives in the cave (real props of the model). */
export const BATCAVE_PLACE_SPOTS = {
  /** Batcomputer: phone + text, stand at its two sides in front. */
  comms: { at: [-2.0, -1.4] as World, groundY: -1.0, phone: [-2.48, -0.68] as World, text: [-1.58, -0.68] as World },
  /** Training ring on the turntable, beside the car. */
  gym: {
    at: [3.2, -2.0] as World,
    groundY: -2.39,
    ring: [
      [2.75, -2.0],
      [3.65, -2.0],
      [3.2, -1.55],
      [3.2, -2.45],
    ] as World[],
  },
  /** Gadget table on the lower deck. */
  qa: { at: [-1.16, 4.85] as World, groundY: -1.54, stand: [-1.16, 4.05] as World },
  /** Crates on the lower deck. */
  vault: {
    at: [-3.18, 4.42] as World,
    groundY: -1.54,
    spots: [
      [-3.25, 3.85],
      [-2.55, 3.85],
    ] as World[],
  },
  /** Glowing ring tower by the stairs; its crystal floats above it. */
  server: { at: [0.6, 1.85] as World, groundY: -1.3, stand: [-1.1, 2.0] as World, core: [0.6, 0.1, 1.85] as [number, number, number] },
  /** Stand-up ring on the far side of the turntable. */
  standup: { at: [8.2, -2.8] as World, groundY: -2.39, radius: 0.6 },
  /** Janitors come in over the left bridge. */
  janitorGate: [-8.3, 3.4] as World,
};
