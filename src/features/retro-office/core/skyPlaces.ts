import { CANVAS_H, CANVAS_W, SCALE } from "@/features/retro-office/core/constants";
import { SKY_SIZE } from "@/features/retro-office/core/skyStation";
import { IS_SKELD_STYLE } from "@/features/retro-office/core/officeStyle";
import { SKELD_PLACE_SPOTS as AU } from "@/features/retro-office/core/skeld";
import type {
  FacingPoint,
  GymRoute,
  GymWorkoutLocation,
  PhoneBoothRoute,
  QaLabRoute,
  QaLabStationLocation,
  ServerRoomRoute,
  SmsBoothRoute,
} from "@/features/retro-office/core/types";

/**
 * Sky Station places (AO, 3 Dec 2026): where each Hermes3D function lives in
 * the island scene, as magical equipment modelled in blender/sky-station.blend
 * (objects sky_place_*). Every number here is world x/z and must match those
 * objects. Agents never use the classic office rooms in this style: each
 * route below sends them straight to a stand point next to the equipment.
 *
 *  comms   pink-gold crystal arch (phone + text)  main island, by the pink houses
 *  gym     rune training circle (skills)           main island, by the windmill
 *  qa      crystal-ball inspection stand (QA)      main island, by the windmill
 *  vault   gold-purple treasure chest (memory)     east island (the middle one)
 *  server  floating crystal core + data rings      birdcage tower island; agents
 *          stand at its link crystal at the ladder foot on the east island,
 *          because the tower top cannot be walked to
 *  standup star dais (stand-up meeting)            main island, west side
 */

export type SkyPlaceId = "comms" | "gym" | "qa" | "vault" | "server" | "standup";

type World = [number, number];

export type SkyPlace = {
  id: SkyPlaceId;
  /** Thai name shown on the card. */
  name: string;
  emoji: string;
  /** What it is for (Thai, one line). */
  use: string;
  /** Centre of the equipment (world x, z). */
  at: World;
  /** Height of the click box and of the camera target above the ground. */
  height: number;
  /** Radius (world) of the click box. */
  radius: number;
  /** Ground height (world y) under the middle of the equipment, from Blender. */
  groundY: number;
  /** interactionTarget values that count as "using it". */
  targets: string[];
};

const SKY_STATION_PLACES: SkyPlace[] = [
  {
    id: "comms",
    groundY: -1.84,
    name: "เสาคริสตัลสื่อสาร",
    emoji: "📞",
    use: "ส่งข้อความ / โทร / ใช้เสียง",
    at: [3.2, 3.6],
    height: 1.7 * SKY_SIZE,
    radius: 0.42 * SKY_SIZE,
    targets: ["phone_booth", "sms_booth"],
  },
  {
    id: "gym",
    groundY: -0.56,
    name: "ลานวงแหวนรูน",
    emoji: "✨",
    use: "ฝึก / เรียกใช้ Skill",
    at: [5.35, 1.6],
    height: 0.6 * SKY_SIZE,
    radius: 0.75 * SKY_SIZE,
    targets: ["gym"],
  },
  {
    id: "qa",
    groundY: -0.62,
    name: "แท่นตรวจลูกแก้ว",
    emoji: "🔮",
    use: "ตรวจงาน / แก้บั๊ก (QA)",
    at: [6.9, 2.15],
    height: 1.3 * SKY_SIZE,
    radius: 0.35 * SKY_SIZE,
    targets: ["qa_lab"],
  },
  {
    id: "vault",
    groundY: 1.2,
    name: "หีบสมบัติความจำ",
    emoji: "🗝️",
    use: "บันทึกความจำ / คลังทักษะ",
    at: [9.2, -1.95],
    height: 0.9 * SKY_SIZE,
    radius: 0.5 * SKY_SIZE,
    targets: ["gym"],
  },
  {
    id: "server",
    groundY: 0.8,
    name: "แท่นพลังงานคริสตัล",
    emoji: "💠",
    use: "รันคำสั่ง / Tools / GitHub",
    at: [7.3, -3.05],
    height: 1.4 * SKY_SIZE,
    radius: 0.4 * SKY_SIZE,
    targets: ["server_room"],
  },
  {
    id: "standup",
    groundY: -2.08,
    name: "ลานดาวประชุม",
    emoji: "⭐",
    use: "ประชุม Standup",
    at: [2.5, 1.75],
    height: 0.4 * SKY_SIZE,
    radius: 0.8 * SKY_SIZE,
    targets: ["meeting_room"],
  },
];

/**
 * The Skeld's places are rooms of the ship (core/skeld.ts); the Thai names
 * say which room each one is.
 */
const SKELD_PLACES: SkyPlace[] = [
  {
    id: "comms",
    groundY: AU.comms.groundY,
    name: "ห้องสื่อสาร (Comms)",
    emoji: "📞",
    use: "ส่งข้อความ / โทร / ใช้เสียง",
    at: AU.comms.at,
    height: 0.6,
    radius: 0.9,
    targets: ["phone_booth", "sms_booth"],
  },
  {
    id: "gym",
    groundY: AU.gym.groundY,
    name: "ห้องเครื่องปฏิกรณ์ (Reactor)",
    emoji: "✨",
    use: "ฝึก / เรียกใช้ Skill",
    at: AU.gym.at,
    height: 0.4,
    radius: 0.6,
    targets: ["gym"],
  },
  {
    id: "qa",
    groundY: AU.qa.groundY,
    name: "เครื่องสแกน MedBay",
    emoji: "🔍",
    use: "ตรวจงาน / แก้บั๊ก (QA)",
    at: AU.qa.at,
    height: 0.6,
    radius: 0.75,
    targets: ["qa_lab"],
  },
  {
    id: "vault",
    groundY: AU.vault.groundY,
    name: "ลังในห้องเก็บของ (Storage)",
    emoji: "🗝️",
    use: "บันทึกความจำ / คลังทักษะ",
    at: AU.vault.at,
    height: 0.5,
    radius: 0.4,
    targets: ["gym"],
  },
  {
    id: "server",
    groundY: AU.server.groundY,
    name: "ห้องไฟฟ้า (Electrical)",
    emoji: "💠",
    use: "รันคำสั่ง / Tools / GitHub",
    at: AU.server.at,
    height: 1.0,
    radius: 0.6,
    targets: ["server_room"],
  },
  {
    id: "standup",
    groundY: AU.standup.groundY,
    name: "โต๊ะปุ่มฉุกเฉิน (Cafeteria)",
    emoji: "⭐",
    use: "ประชุม Standup",
    at: AU.standup.at,
    height: 0.4,
    radius: 1.0,
    targets: ["meeting_room"],
  },
];

export const SKY_PLACES: SkyPlace[] = IS_SKELD_STYLE ? SKELD_PLACES : SKY_STATION_PLACES;

/** The server's big floating crystal on the birdcage tower island (world x, y, z). */
export const SKY_SERVER_CORE: [number, number, number] = IS_SKELD_STYLE
  ? AU.server.core
  : [3.15, 5.08 + 0.92 * SKY_SIZE, -3.45];

export const getSkyPlace = (id: SkyPlaceId) => SKY_PLACES.find((place) => place.id === id)!;

const toCanvas = ([worldX, worldZ]: World) => ({
  x: worldX / SCALE + CANVAS_W / 2,
  y: worldZ / SCALE + CANVAS_H / 2,
});

/** facing 0 looks to +z (south), PI/2 to +x: the office's convention. */
const facingTo = (from: World, to: World) => Math.atan2(to[0] - from[0], to[1] - from[1]);

const stand = (at: World, look: World): FacingPoint => ({
  ...toCanvas(at),
  facing: facingTo(at, look),
});

/**
 * A stand point first set for full-size props, pulled in to match their 2/3
 * size. The Skeld's points are final as written.
 */
const near = (item: World, at: World): World =>
  IS_SKELD_STYLE
    ? at
    : [item[0] + (at[0] - item[0]) * 0.75, item[1] + (at[1] - item[1]) * 0.75];

const COMMS_PHONE = stand(
  IS_SKELD_STYLE ? AU.comms.phone : near(getSkyPlace("comms").at, [2.7, 3.35]),
  getSkyPlace("comms").at,
);
const COMMS_TEXT = stand(
  IS_SKELD_STYLE ? AU.comms.text : near(getSkyPlace("comms").at, [2.72, 3.85]),
  getSkyPlace("comms").at,
);
const QA_STAND = stand(
  IS_SKELD_STYLE ? AU.qa.stand : near(getSkyPlace("qa").at, [6.42, 1.85]),
  getSkyPlace("qa").at,
);
const SERVER_STAND = stand(IS_SKELD_STYLE ? AU.server.stand : [7.65, -2.6], getSkyPlace("server").at);

const GYM_CENTRE = getSkyPlace("gym").at;
const VAULT_SPOTS: World[] = (
  IS_SKELD_STYLE
    ? AU.vault.spots
    : ([
        [8.45, -1.65],
        [8.45, -2.3],
      ] as World[])
).map((spot) => near(getSkyPlace("vault").at, spot));
const RING_SPOTS: World[] = (
  IS_SKELD_STYLE
    ? AU.gym.ring
    : ([
        [4.95, 1.6],
        [5.85, 1.5],
        [5.35, 2.05],
        [5.6, 1.15],
      ] as World[])
).map((spot) => near(getSkyPlace("gym").at, spot));

/**
 * Gym trips (skills, memory): the rune ring and the memory chest take turns,
 * so the first agent trains in the ring, the second opens the chest, ...
 */
export const SKY_GYM_LOCATIONS: GymWorkoutLocation[] = [
  { ...stand(RING_SPOTS[0], GYM_CENTRE), workoutStyle: "stretch" },
  { ...stand(VAULT_SPOTS[0], getSkyPlace("vault").at), workoutStyle: "stretch" },
  { ...stand(RING_SPOTS[1], GYM_CENTRE), workoutStyle: "box" },
  { ...stand(VAULT_SPOTS[1], getSkyPlace("vault").at), workoutStyle: "stretch" },
  { ...stand(RING_SPOTS[2], GYM_CENTRE), workoutStyle: "lift" },
  { ...stand(RING_SPOTS[3], GYM_CENTRE), workoutStyle: "stretch" },
];

/** True for a gym spot at the memory chest: agents stand there, not train. */
export const isSkyVaultSpot = (x: number, y: number) =>
  VAULT_SPOTS.some((spot) => {
    const point = toCanvas(spot);
    return Math.hypot(point.x - x, point.y - y) < 12;
  });

export const SKY_QA_STATIONS: QaLabStationLocation[] = [{ ...QA_STAND, stationType: "console" }];

const STANDUP_CENTRE = getSkyPlace("standup").at;
const STANDUP_RADIUS = IS_SKELD_STYLE ? AU.standup.radius : 0.48;
/** Stand-up seats: a ring round the star dais, everyone facing the middle. */
export const SKY_MEETING_SEATS: FacingPoint[] = [0, 1, 2, 3, 4, 5].map((index) => {
  const angle = (index / 6) * Math.PI * 2 + 0.3;
  const at: World = [
    STANDUP_CENTRE[0] + Math.sin(angle) * STANDUP_RADIUS,
    STANDUP_CENTRE[1] + Math.cos(angle) * STANDUP_RADIUS,
  ];
  return stand(at, STANDUP_CENTRE);
});

// Routes: one stage, straight to the stand point (no doors on the islands).
export const skyServerRoute = (): ServerRoomRoute => ({
  stage: "terminal",
  targetX: SERVER_STAND.x,
  targetY: SERVER_STAND.y,
  facing: SERVER_STAND.facing,
});
export const skyPhoneBoothRoute = (): PhoneBoothRoute => ({
  stage: "receiver",
  targetX: COMMS_PHONE.x,
  targetY: COMMS_PHONE.y,
  facing: COMMS_PHONE.facing,
});
export const skySmsBoothRoute = (): SmsBoothRoute => ({
  stage: "typing",
  targetX: COMMS_TEXT.x,
  targetY: COMMS_TEXT.y,
  facing: COMMS_TEXT.facing,
});
export const skyGymRoute = (target: FacingPoint): GymRoute => ({
  stage: "workout",
  targetX: target.x,
  targetY: target.y,
  facing: target.facing,
});
export const skyQaLabRoute = (target: FacingPoint): QaLabRoute => ({
  stage: "station",
  targetX: target.x,
  targetY: target.y,
  facing: target.facing,
});

/** Janitors: in over the work island's bridge, round the equipment, out again. */
export const SKY_JANITOR_GATE: FacingPoint = IS_SKELD_STYLE
  ? stand(AU.janitorGate, [10, -0.68])
  : stand([-2.9, 2.5], [0, 2.5]);
export const SKY_JANITOR_STOPS: FacingPoint[] = IS_SKELD_STYLE
  ? [
      stand([5.29, -1.46], [5.29, -2.2]),
      stand(AU.vault.spots[1], getSkyPlace("vault").at),
      stand(AU.qa.stand, getSkyPlace("qa").at),
      stand(AU.comms.text, getSkyPlace("comms").at),
      stand([0.87, -3.63], AU.standup.at),
      stand(AU.server.stand, getSkyPlace("server").at),
    ]
  : [
      stand([2.0, 2.6], STANDUP_CENTRE),
      stand([2.4, 3.0], getSkyPlace("comms").at),
      stand([6.1, 1.95], GYM_CENTRE),
      stand([8.4, -2.0], getSkyPlace("vault").at),
      stand([8.0, -1.3], [8.4, -2.0]),
      stand([-4.6, 2.6], [-6.3, 1.9]),
    ];

/**
 * Nav cells (index row * 72 + column) under the equipment, so nobody walks
 * through it. Only the parts that stand on walkable ground are listed.
 */
export const SKY_BLOCKED_CELLS: number[] = (() => {
  // The Skeld's props and desks are already left out of its ground file.
  if (IS_SKELD_STYLE) return [];
  const cells = new Set<number>();
  const block = (at: World, radius: number) => {
    const centre = toCanvas(at);
    const reach = radius / SCALE;
    // Always the cell under the middle, however small the prop.
    cells.add(Math.floor(centre.y / 25) * 72 + Math.floor(centre.x / 25));
    for (let row = 0; row < 72; row += 1) {
      for (let column = 0; column < 72; column += 1) {
        const x = column * 25 + 12.5;
        const y = row * 25 + 12.5;
        if (Math.hypot(x - centre.x, y - centre.y) <= reach) cells.add(row * 72 + column);
      }
    }
  };
  block(getSkyPlace("comms").at, 0.3 * SKY_SIZE);
  block(getSkyPlace("qa").at, 0.28 * SKY_SIZE);
  block(getSkyPlace("vault").at, 0.38 * SKY_SIZE);
  block(getSkyPlace("server").at, 0.25 * SKY_SIZE);
  return [...cells];
})();
