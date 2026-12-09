import { withAssetVersion } from "./assetVersion";
/**
 * The Skeld style (AO, 3 Dec 2026), in place of the Batcave: built the same
 * way as Sky Station, so all the Sky Station machinery (desks, desk magic,
 * places, landmarks, camera shots, agent cards) runs on it. Only the numbers
 * differ; they live here and core/skyStation.ts + core/skyPlaces.ts pick them
 * when the style is on.
 *
 * Map: "Among Us - Map 'The Skeld'" by Pablopcb, Sketchfab
 * (https://sketchfab.com/3d-models/among-us-map-the-skeld-59a93886f9e74ff6836dff0c269da45f),
 * CC-BY-4.0. In blender/skeld.blend it is scaled x3.6 and centred on the
 * origin, floor at y 0. The four corner tables of the Cafeteria are taken out
 * and the 4 desk sets (Sky Station's magical desks, recoloured white and
 * teal; objects au_set_*) stand where they were; the middle table with the
 * emergency button stays for stand-ups. Exported as public/models/skeld.glb
 * (Draco + WebP). The walkable floor (one connected area, walls and props left
 * out, the desk tops too) is rayed in Blender and shipped as skeld-ground.json.
 *
 * Agents in this style are crewmates (objects/agentGlbBodies.tsx), from
 * "Among Us Pack" by hemsacheeng, Sketchfab
 * (https://sketchfab.com/3d-models/among-us-pack-f042f6f09ea84c069e54b3b7e2365146),
 * CC-BY-4.0.
 *
 * Every number is world x/z (three.js: x right, z towards the camera).
 */

type World = [number, number];

export const SKELD_URL = withAssetVersion("/models/skeld.glb");
export const SKELD_GROUND_URL = withAssetVersion("/models/skeld-ground.json");
/** Fine wall clearance (blender/skeld_clearance.py): agents walk mid-corridor. */
export const SKELD_CLEAR_URL = withAssetVersion("/models/skeld-clear.json");

/** The Cafeteria (desks) and Storage. */
export const SKELD_WORK_CENTER: World = [0.87, -4.6];
export const SKELD_STORAGE_CENTER: World = [0.2, 4.6];
/** Heights for the camera shots of those two. */
export const SKELD_WORK_SHOT_Y = 0;
export const SKELD_STORAGE_SHOT_Y = 0;
export const SKELD_CAMERA_TARGET: [number, number, number] = [0, 0, 0.4];
export const SKELD_OVERVIEW_ZOOM = 30;

/**
 * Chairs of the 5 desk sets: four where the Cafeteria's corner tables were,
 * one between the top two; desks towards the camera (yaw 0). Must match au_set_*_chair in skeld.blend.
 * Each chair cell is walkable and canvas y mod 25 >= 20 (outside its desk).
 */
export const SKELD_DESK_SEATS: World[] = [
  // On the map's own chairs at its computers (AO, 3 Dec 2026): the three
  // Admin wall screens, the Navigation console, Security's monitors. The
  // crewmate's "sit" clip lifts it onto the seat (0.17-0.2 high).
  [3.82, 0.819],
  [4.5, 0.819],
  [5.18, 0.819],
  [13.62, -0.531],
  [-7.5, -1.86],
  // Communications (AO, 9 Dec 2026): admin takes clients' jobs in, so it
  // stands at the computer in the room's back-left corner, as crewmates do
  // their tasks. Canvas y mod 25 >= 20, like the chairs.
  [2.95, 6.7],
];
/** Which way each agent faces at its computer (radians about +y, 0 = +z). */
export const SKELD_DESK_YAW = [Math.PI, Math.PI, Math.PI, Math.PI / 2, Math.PI, -1.95];
/** Stations with no chair: the agent works standing up. */
export const SKELD_DESK_STANDING = [false, false, false, false, false, true];
/**
 * Where the seated body is drawn, from its seat (world units). The seat
 * itself must stay on its nav cell (canvas y mod 25 >= 20), so a chair whose
 * cushion is off that line is fixed here: Navigation's cushion spans x
 * 13.59-13.83, z -0.85 to -0.55, so its centre is (13.71, -0.70), measured
 * from skeld.glb, the model in use (AO, 10 Dec 2026: Claude sat off it).
 */
export const SKELD_DESK_SIT_SHIFT: World[] = [[0, 0], [0, 0], [0, 0], [0.09, -0.169], [0, 0], [0, 0]];

/**
 * Each bot's own station by its job (AO, 9 Dec 2026), matched on the agent's
 * id or name (lower case). Seat numbers are SKELD_DESK_SEATS indexes.
 *  Claude  Navigation: the pilot's seat; it gives the orders
 *  Lead    Admin, middle screen: hands work out, beside the ship's map table
 *  Memo    Admin, left screen: the board, notes and summaries, next to Lead
 *  Pixel   Admin, right screen: pictures, on the big screens
 *  dev     Security: watches the cameras and fixes what breaks
 *  admin   Communications: clients' jobs come in over the radio
 */
export const SKELD_ROLE_SEATS: Record<string, number> = {
  claude: 3,
  lead: 1,
  default: 1,
  main: 1,
  memo: 0,
  pixel: 2,
  dev: 4,
  fixer: 4,
  admin: 5,
  intake: 5,
};

export const SKELD_LANDMARKS: Array<{ name: string; at: World }> = [
  { name: "navigation", at: [13.0, -0.7] },
  { name: "upper engine", at: [-10.57, -3.37] },
  { name: "lower engine", at: [-10.57, 5.18] },
  { name: "admin", at: [4.28, 1.12] },
  { name: "shields", at: [7.43, 4.5] },
  { name: "security", at: [-7.87, -0.67] },
  { name: "o2", at: [5.29, -1.46] },
];

/** Where each Hermes3D function lives on the ship (rooms of the map). */
export const SKELD_PLACE_SPOTS = {
  /** Communications: the console at the back of the room. */
  comms: { at: [4.05, 7.2] as World, groundY: 0, phone: [3.6, 6.6] as World, text: [4.5, 6.6] as World },
  /** Reactor: a ring of 4 on its floor. */
  gym: {
    at: [-12.83, -0.6] as World,
    groundY: 0,
    ring: [
      [-13.28, -0.6],
      [-12.38, -0.6],
      [-12.83, -1.05],
      [-12.83, -0.15],
    ] as World[],
  },
  /** MedBay: the scanner. */
  qa: { at: [-3.6, -0.56] as World, groundY: 0, stand: [-4.3, -0.56] as World },
  /** Storage: the crates in the middle. */
  vault: {
    at: [0.0, 4.5] as World,
    groundY: 0,
    spots: [
      [-1.12, 3.83],
      [1.12, 4.28],
    ] as World[],
  },
  /** Electrical: the wiring panel; its crystal floats above it. */
  server: { at: [-4.5, 1.35] as World, groundY: 0, stand: [-4.5, 2.0] as World, core: [-4.5, 1.4, 1.35] as [number, number, number] },
  /** Cafeteria: round the emergency-button table. */
  standup: { at: [0.87, -4.58] as World, groundY: 0, radius: 0.95 },
  /** Janitors come in from Navigation. */
  janitorGate: [13.05, -0.68] as World,
};
