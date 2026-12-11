import { CANVAS_H, CANVAS_W, SCALE } from "@/features/retro-office/core/constants";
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

export const SKY_PLACES: SkyPlace[] = SKELD_PLACES;

/** The server's big floating crystal on the birdcage tower island (world x, y, z). */
export const SKY_SERVER_CORE: [number, number, number] = AU.server.core;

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
  at;

const COMMS_PHONE = stand(
  AU.comms.phone,
  getSkyPlace("comms").at,
);
const COMMS_TEXT = stand(
  AU.comms.text,
  getSkyPlace("comms").at,
);
const QA_STAND = stand(
  AU.qa.stand,
  getSkyPlace("qa").at,
);
const SERVER_STAND = stand(AU.server.stand, getSkyPlace("server").at);

const GYM_CENTRE = getSkyPlace("gym").at;
const VAULT_SPOTS: World[] = (
  AU.vault.spots
).map((spot) => near(getSkyPlace("vault").at, spot));
const RING_SPOTS: World[] = (
  AU.gym.ring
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
const STANDUP_RADIUS = AU.standup.radius;
/** Stand-up seats: a ring round the star dais, everyone facing the middle. */
export const SKY_MEETING_SEATS: FacingPoint[] = [0, 1, 2, 3, 4, 5].map((index) => {
  const angle = (index / 6) * Math.PI * 2 + 0.3;
  const at: World = [
    STANDUP_CENTRE[0] + Math.sin(angle) * STANDUP_RADIUS,
    STANDUP_CENTRE[1] + Math.cos(angle) * STANDUP_RADIUS,
  ];
  return stand(at, STANDUP_CENTRE);
});

/**
 * Close round the blue table, just outside its low benches (table top 0.6,
 * benches 0.7-0.8, measured from skeld.glb): a tight ring like crewmates at
 * the emergency button (AO, 10 Dec 2026; was 1.15, too far out).
 */
const BRIEFING_RADIUS = 0.88;
/**
 * A briefing (AO, 9 Dec 2026): those present stand evenly round the blue
 * round table, facing its middle. The first (Claude, giving the job) stands
 * on the far side, facing the camera; the others spread round from there.
 */
export const skyBriefingSpot = (index: number, count: number): FacingPoint => {
  const angle = Math.PI + (index / Math.max(count, 1)) * Math.PI * 2;
  const at: World = [
    STANDUP_CENTRE[0] + Math.sin(angle) * BRIEFING_RADIUS,
    STANDUP_CENTRE[1] + Math.cos(angle) * BRIEFING_RADIUS,
  ];
  return stand(at, STANDUP_CENTRE);
};

/**
 * A seat on the low benches round the blue table (0.7-0.8 out, see above),
 * facing the table: where the roaming Luffy sits down (core/luffy.ts).
 */
export const skyBenchSeat = (index: number): FacingPoint => {
  const angle = 0.5 + (index / 6) * Math.PI * 2;
  const at: World = [
    STANDUP_CENTRE[0] + Math.sin(angle) * 0.75,
    STANDUP_CENTRE[1] + Math.cos(angle) * 0.75,
  ];
  return stand(at, STANDUP_CENTRE);
};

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
export const SKY_JANITOR_GATE: FacingPoint = stand(AU.janitorGate, [10, -0.68]);
export const SKY_JANITOR_STOPS: FacingPoint[] = [
      stand([5.29, -1.46], [5.29, -2.2]),
      stand(AU.vault.spots[1], getSkyPlace("vault").at),
      stand(AU.qa.stand, getSkyPlace("qa").at),
      stand(AU.comms.text, getSkyPlace("comms").at),
      stand([0.87, -3.63], AU.standup.at),
      stand(AU.server.stand, getSkyPlace("server").at),
    ];

/**
 * Nav cells (index row * 72 + column) under the equipment, so nobody walks
 * through it. Only the parts that stand on walkable ground are listed.
 */
// The Skeld's props and desks are already left out of its ground file.
export const SKY_BLOCKED_CELLS: number[] = [];
