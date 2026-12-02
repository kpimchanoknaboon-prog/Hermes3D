"use client";

import { IS_LOFT_STYLE, IS_PACK_STYLE, OFFICE_SURFACES } from "@/features/retro-office/core/officeStyle";
import { useAnimations, useGLTF } from "@react-three/drei";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { useFrame } from "@react-three/fiber";
import { memo, Suspense, useEffect, useMemo, useRef, type ReactNode } from "react";
import type * as THREE from "three";
import {
  Box3,
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Raycaster,
  TorusGeometry,
  Vector3,
} from "three";
import {
  LOFT_CAMERA_XZ,
  LOFT_DECK_CENTER,
  LOFT_DECK_PROPS,
  LOFT_DECK_RADIUS,
  LOFT_DESK_MODEL,
  LOFT_DESK_SEATS,
  LOFT_ISLANDS_CENTER,
  LOFT_ISLANDS_WIDTH,
  type LoftDeckProp,
} from "@/features/retro-office/core/loftDeck";
import {
  ISLAND_CELL,
  ISLAND_COLS,
  ISLAND_ROWS,
  setLoftIslandGround,
} from "@/features/retro-office/core/loftIsland";
import {
  CANVAS_H,
  CANVAS_W,
  EAST_WING_ROOM_HEIGHT,
  EAST_WING_ROOM_TOP_Y,
  GYM_ROOM_WIDTH,
  GYM_ROOM_X,
  QA_LAB_WIDTH,
  QA_LAB_X,
  SCALE,
} from "@/features/retro-office/core/constants";
import {
  CITY_PATH_ZONE,
  LOCAL_OFFICE_CANVAS_HEIGHT,
  LOCAL_OFFICE_CANVAS_WIDTH,
  REMOTE_OFFICE_ZONE,
} from "@/features/retro-office/core/district";
import { toWorld } from "@/features/retro-office/core/geometry";
import {
  getCarpetTextures,
  getWoodFloorTextures,
  getConcreteTextures,
  getGrassTextures,
  getPlasterTextures,
  withRepeat,
} from "@/features/retro-office/core/proceduralTextures";


/** Carpet (pack) vs. the original lacquered wood floor (classic). */
const FLOOR_FINISH = IS_PACK_STYLE
  ? { normalScale: [0.4, 0.4] as [number, number], roughness: 0.95, metalness: 0 }
  : {
      normalScale: [0.6, 0.6] as [number, number],
      clearcoat: 0.2,
      clearcoatRoughness: 0.6,
      metalness: 0.02,
    };
function FramedPicture({
  position,
  rotY = 0,
  w = 0.52,
  h = 0.38,
  frameColor = "#1c1008",
  bgColor = "#f0ece0",
  art,
}: {
  position: [number, number, number];
  rotY?: number;
  w?: number;
  h?: number;
  frameColor?: string;
  bgColor?: string;
  art: ReactNode;
}) {
  const frameDepth = 0.028;
  const inset = 0.038;
  const artZ = frameDepth / 2 + 0.007;

  return (
    <group position={position} rotation={[0, rotY, 0]}>
      <mesh>
        <boxGeometry args={[w, h, frameDepth]} />
        <meshStandardMaterial
          color={frameColor}
          roughness={0.75}
          metalness={0.18}
        />
      </mesh>
      <mesh position={[0, 0, frameDepth / 2 + 0.003]}>
        <boxGeometry args={[w - inset * 2, h - inset * 2, 0.005]} />
        <meshStandardMaterial color={bgColor} roughness={0.95} metalness={0} />
      </mesh>
      <group position={[0, 0, artZ]}>{art}</group>
    </group>
  );
}

function UsaFlagArt() {
  const flagWidth = 0.52;
  const flagHeight = 0.3;
  const stripeHeight = flagHeight / 13;
  const cantonWidth = flagWidth * 0.4;
  const cantonHeight = stripeHeight * 7;

  return (
    <>
      {Array.from({ length: 13 }).map((_, index) => (
        <mesh
          key={`usa-stripe-${index}`}
          position={[0, flagHeight / 2 - stripeHeight / 2 - index * stripeHeight, 0]}
        >
          <planeGeometry args={[flagWidth, stripeHeight]} />
          <meshBasicMaterial
            color={index % 2 === 0 ? "#b22234" : "#ffffff"}
            side={2}
          />
        </mesh>
      ))}
      <mesh
        position={[
          -flagWidth / 2 + cantonWidth / 2,
          flagHeight / 2 - cantonHeight / 2,
          0.001,
        ]}
      >
        <planeGeometry args={[cantonWidth, cantonHeight]} />
        <meshBasicMaterial color="#3c3b6e" side={2} />
      </mesh>
      {Array.from({ length: 5 }).map((_, row) =>
        Array.from({ length: 6 }).map((__, column) => (
          <mesh
            key={`usa-star-${row}-${column}`}
            position={[
              -flagWidth / 2 + 0.04 + column * 0.025,
              flagHeight / 2 - 0.03 - row * 0.035,
              0.002,
            ]}
          >
            <circleGeometry args={[0.0045, 6]} />
            <meshBasicMaterial color="#ffffff" side={2} />
          </mesh>
        )),
      )}
    </>
  );
}

function BrazilFlagArt() {
  return (
    <>
      <mesh position={[0, 0, 0]}>
        <planeGeometry args={[0.52, 0.3]} />
        <meshBasicMaterial color="#009b3a" side={2} />
      </mesh>
      <mesh position={[0, 0, 0.001]} rotation={[0, 0, Math.PI / 4]}>
        <planeGeometry args={[0.25, 0.25]} />
        <meshBasicMaterial color="#ffdf00" side={2} />
      </mesh>
      <mesh position={[0, 0, 0.002]}>
        <circleGeometry args={[0.068, 28]} />
        <meshBasicMaterial color="#002776" side={2} />
      </mesh>
      <mesh position={[0, 0.004, 0.003]} rotation={[0, 0, -0.22]}>
        <planeGeometry args={[0.19, 0.026]} />
        <meshBasicMaterial color="#ffffff" side={2} />
      </mesh>
    </>
  );
}

function OfficeFlagPole({
  position,
  rotY = 0,
  art,
}: {
  position: [number, number, number];
  rotY?: number;
  art: ReactNode;
}) {
  return (
    <group position={position} rotation={[0, rotY, 0]}>
      <mesh position={[0, 0.08, 0]} receiveShadow>
        <cylinderGeometry args={[0.22, 0.28, 0.16, 18]} />
        <meshStandardMaterial color="#3a3229" roughness={0.94} metalness={0.08} />
      </mesh>
      <mesh position={[0, 1.32, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.024, 0.03, 2.48, 14]} />
        <meshStandardMaterial color="#c4c9d1" roughness={0.32} metalness={0.88} />
      </mesh>
      <mesh position={[0, 2.6, 0]}>
        <sphereGeometry args={[0.06, 16, 16]} />
        <meshStandardMaterial color="#d4af37" roughness={0.28} metalness={0.92} />
      </mesh>
      <mesh position={[0.3, 2.34, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 0.62, 10]} />
        <meshStandardMaterial color="#c4c9d1" roughness={0.32} metalness={0.88} />
      </mesh>
      <group position={[0.42, 2.16, 0.02]} scale={[1.9, 1.9, 1.9]}>
        {art}
      </group>
    </group>
  );
}

// One perimeter wall: a solid plaster wall with a thin dark cap trim on top.
// Roughly 1.7 units tall overall so the walls read taller than agents (~1.0)
// and tall furniture such as the fridge (~1.4). The x/z footprint still
// matches the old 1-unit tall box exactly so navigation and tests are
// unaffected.
function PerimeterWall({
  center,
  length,
  axis,
}: {
  center: [number, number];
  length: number;
  axis: "x" | "z";
}) {
  const plaster = useMemo(
    () => withRepeat(getPlasterTextures(), Math.max(2, Math.round(length / 2)), 1),
    [length],
  );
  const thickness = 0.12;
  const wallHeight = 1.65;
  const capHeight = 0.05;
  // Maps (along-wall, height, across-wall) sizes onto world axes.
  const dims = (
    along: number,
    height: number,
    across: number,
  ): [number, number, number] =>
    axis === "x" ? [along, height, across] : [across, height, along];

  return (
    <group position={[center[0], 0, center[1]]}>
      <mesh position={[0, wallHeight / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={dims(length, wallHeight, thickness)} />
        <meshStandardMaterial
          color={OFFICE_SURFACES.perimeterWall}
          map={plaster.map}
          roughnessMap={plaster.roughnessMap}
          normalMap={plaster.normalMap}
          normalScale={[0.5, 0.5]}
          roughness={0.92}
          metalness={0.02}
        />
      </mesh>
      <mesh position={[0, wallHeight + capHeight / 2, 0]} castShadow>
        <boxGeometry args={dims(length, capHeight, thickness)} />
        <meshStandardMaterial color="#2b2f33" roughness={0.42} metalness={0.68} />
      </mesh>
    </group>
  );
}

// Layered foliage clumps sitting on top of a planter box: slightly offset
// flattened spheres in varied greens instead of a flat green slab.
function PlanterFoliage({
  position,
  spread = 1,
}: {
  position: [number, number, number];
  spread?: number;
}) {
  const clumps: {
    offset: [number, number, number];
    scale: [number, number, number];
    color: string;
  }[] = [
    { offset: [-0.14 * spread, 0, 0.015], scale: [0.13, 0.06, 0.075], color: "#4e7a2f" },
    { offset: [0.02 * spread, 0.012, -0.02], scale: [0.15, 0.07, 0.085], color: "#5f8f38" },
    { offset: [0.15 * spread, 0.004, 0.02], scale: [0.12, 0.055, 0.07], color: "#6da345" },
  ];
  return (
    <group position={position}>
      {clumps.map((clump, index) => (
        <mesh
          key={`foliage-${index}`}
          position={clump.offset}
          scale={clump.scale}
          castShadow
        >
          <sphereGeometry args={[1, 12, 10]} />
          <meshStandardMaterial color={clump.color} roughness={0.98} metalness={0} />
        </mesh>
      ))}
    </group>
  );
}

/**
 * Loft style (AO, 2 Dec 2026): no office at all. The floating islands of the
 * "cloud station" model sit in the middle of the scene, sized so the hills
 * fill the agents' walking grid, inside that model's lavender sky, with the
 * slow snow shell of the "office sphere" model round them. The agents walk on
 * the hill tops: once the islands load, every nav cell is rayed from above
 * and the ground heights go to core/loftIsland.
 */
const LOFT_SNOW_URL = "/office-assets/models/loft/snow.glb";
const LOFT_SKY_URL = "/office-assets/models/loft/cloud-sky.glb";
const LOFT_CLOUD_STATION_URL = "/office-assets/models/loft/cloud-station.glb";

/** Where the camera looks: between the islands and the work deck. */
export const LOFT_ISLAND_CAMERA_TARGET: [number, number, number] = [
  LOFT_CAMERA_XZ[0],
  1,
  LOFT_CAMERA_XZ[1],
];

// Cloud station sky sphere: radius ~6.3, centred at (0.08, 0.12, -1.5) in the model.
const SKY_SCALE = 30;
const SKY_CENTER: [number, number, number] = [0.08, 0.12, -1.5];

type SkyMesh = {
  isMesh?: boolean;
  renderOrder: number;
  frustumCulled: boolean;
  material: { depthWrite: boolean; fog: boolean; clone: () => SkyMesh["material"] };
};

function LoftCloudSky() {
  const { scene } = useGLTF(LOFT_SKY_URL);
  const sky = useMemo(() => {
    const copy = scene.clone(true);
    copy.traverse((child) => {
      const mesh = child as unknown as SkyMesh;
      if (!mesh.isMesh) return;
      const material = mesh.material.clone();
      material.depthWrite = false;
      material.fog = false;
      mesh.material = material;
      mesh.renderOrder = -9;
      mesh.frustumCulled = false;
    });
    return copy;
  }, [scene]);
  return (
    <primitive
      object={sky}
      position={[-SKY_CENTER[0] * SKY_SCALE, -SKY_CENTER[1] * SKY_SCALE, -SKY_CENTER[2] * SKY_SCALE]}
      scale={SKY_SCALE}
    />
  );
}

const isSkyMesh = (mesh: THREE.Mesh) =>
  (mesh.material as THREE.Material | undefined)?.name === "sky_MAT";
const isHillMesh = (mesh: THREE.Mesh) =>
  (mesh.material as THREE.Material | undefined)?.name === "hills_MAT";
/** Things agents may pass under or that move: not obstacles on the ground. */
const isLooseMesh = (mesh: THREE.Mesh) => {
  if ((mesh as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) return true; // fish
  const name = `${mesh.name} ${mesh.parent?.name ?? ""}`;
  return /cloud|flag|rope|icosphere|fish|windsock/i.test(name);
};

/**
 * Rays every nav cell from above. A cell is ground when the first solid thing
 * hit is a hill top facing up (kind 1) or the work deck or a bridge (kind 2);
 * houses, the windmill and the cage block it.
 */
function measureIslandGround(root: THREE.Object3D): { heights: Float32Array; kinds: Uint8Array } {
  root.updateWorldMatrix(true, true);
  const targets: THREE.Object3D[] = [];
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh || isSkyMesh(mesh) || isLooseMesh(mesh)) return;
    targets.push(mesh);
  });
  const heights = new Float32Array(ISLAND_COLS * ISLAND_ROWS).fill(Number.NaN);
  const kinds = new Uint8Array(ISLAND_COLS * ISLAND_ROWS);
  const raycaster = new Raycaster();
  const origin = new Vector3();
  const down = new Vector3(0, -1, 0);
  const normal = new Vector3();
  for (let row = 0; row < ISLAND_ROWS; row += 1) {
    for (let column = 0; column < ISLAND_COLS; column += 1) {
      const [wx, , wz] = toWorld(
        column * ISLAND_CELL + ISLAND_CELL / 2,
        row * ISLAND_CELL + ISLAND_CELL / 2,
      );
      origin.set(wx, 200, wz);
      raycaster.set(origin, down);
      const hit = raycaster.intersectObjects(targets, false)[0];
      if (!hit || !hit.face) continue;
      const object = hit.object as THREE.Mesh;
      const isDeck = Boolean(object.userData.walkable);
      if (!isDeck && !isHillMesh(object)) continue;
      normal.copy(hit.face.normal).transformDirection(object.matrixWorld);
      if (normal.y < 0.7) continue;
      const index = row * ISLAND_COLS + column;
      heights[index] = hit.point.y;
      kinds[index] = isDeck ? 2 : 1;
    }
  }
  return { heights, kinds };
}

/**
 * The flat edge of a hill top on the side facing (towardX, towardZ): walks
 * out from the hill's middle while rays still land on its top, then steps
 * back a little. Returns the spot and its height.
 */
function findHillLanding(
  hill: THREE.Mesh,
  towardX: number,
  towardZ: number,
): { x: number; z: number; y: number } | null {
  const box = new Box3().setFromObject(hill);
  const center = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3());
  const direction = new Vector3(towardX - center.x, 0, towardZ - center.z).normalize();
  const reach = Math.hypot(size.x, size.z) / 2;
  const raycaster = new Raycaster();
  const down = new Vector3(0, -1, 0);
  const normal = new Vector3();
  const found: Array<{ x: number; z: number; y: number }> = [];
  for (let step = 0; step <= 40; step += 1) {
    const distance = (step / 40) * reach;
    const x = center.x + direction.x * distance;
    const z = center.z + direction.z * distance;
    raycaster.set(new Vector3(x, box.max.y + 5, z), down);
    const hit = raycaster.intersectObject(hill, false)[0];
    if (!hit || !hit.face) break;
    normal.copy(hit.face.normal).transformDirection(hill.matrixWorld);
    if (normal.y < 0.75) break;
    found.push({ x, z, y: hit.point.y });
  }
  if (found.length === 0) return null;
  // A couple of steps in from the edge, so the bridge end is on firm ground.
  return found[Math.max(0, found.length - 4)];
}

const DECK_TOP_COLOR = "#2a2233";
const DECK_GLOW_COLOR = "#ff9fe0";

/** A flat plank bridge from a to b (world points, top surface), 2.2 wide. */
function makeBridge(a: Vector3, b: Vector3): THREE.Mesh {
  const length = a.distanceTo(b);
  const geometry = new BoxGeometry(2.2, 0.16, length);
  const mesh = new Mesh(
    geometry,
    new MeshStandardMaterial({ color: "#7a5a8e", roughness: 0.75, metalness: 0.05 }),
  );
  mesh.position.copy(a).add(b).multiplyScalar(0.5);
  mesh.position.y -= 0.08;
  mesh.lookAt(new Vector3(b.x, b.y - 0.08, b.z));
  mesh.userData.walkable = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * The cloud station's islands and fish (its own sky hidden), animated, with
 * the round work deck beside them joined to the two nearest hills by
 * bridges. The islands are moved so the front hill's landing is at y = 0,
 * which is the deck's floor.
 */
function LoftCloudIslands() {
  const gltf = useGLTF(LOFT_CLOUD_STATION_URL);
  const world = useMemo(() => {
    const root = new Group();
    const islands = cloneSkinned(gltf.scene);
    islands.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (isSkyMesh(mesh)) mesh.visible = false;
      mesh.frustumCulled = false; // skinned fish swim out of their rest bounds
    });
    islands.updateWorldMatrix(true, true);
    const box = new Box3();
    islands.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || isSkyMesh(mesh) || isLooseMesh(mesh)) return;
      box.expandByObject(mesh);
    });
    const size = box.getSize(new Vector3());
    const center = box.getCenter(new Vector3());
    const scale = LOFT_ISLANDS_WIDTH / Math.max(size.x, size.z);
    islands.scale.setScalar(scale);
    islands.position.set(
      LOFT_ISLANDS_CENTER[0] - center.x * scale,
      -center.y * scale,
      LOFT_ISLANDS_CENTER[1] - center.z * scale,
    );
    root.add(islands);
    root.updateWorldMatrix(true, true);

    const hills: Record<string, THREE.Mesh> = {};
    islands.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || !isHillMesh(mesh)) return;
      const match = /hill_(\d)/.exec(`${mesh.name} ${mesh.parent?.name ?? ""}`);
      if (match) hills[match[1]] = mesh;
    });
    const [deckX, deckZ] = LOFT_DECK_CENTER;
    const front = hills["1"] ? findHillLanding(hills["1"], deckX, deckZ) : null;
    if (front) {
      islands.position.y -= front.y;
      root.updateWorldMatrix(true, true);
    }

    // The deck: a flat round floor (top at y = 0) with a glowing rim and a
    // rocky cone underneath, like the islands.
    const deck = new Mesh(
      new CylinderGeometry(LOFT_DECK_RADIUS, LOFT_DECK_RADIUS * 0.96, 0.4, 72),
      new MeshStandardMaterial({ color: DECK_TOP_COLOR, roughness: 0.55, metalness: 0.15 }),
    );
    deck.position.set(deckX, -0.2, deckZ);
    deck.userData.walkable = true;
    deck.receiveShadow = true;
    root.add(deck);
    const rim = new Mesh(
      new TorusGeometry(LOFT_DECK_RADIUS - 0.05, 0.07, 8, 96),
      new MeshStandardMaterial({
        color: DECK_GLOW_COLOR,
        emissive: DECK_GLOW_COLOR,
        emissiveIntensity: 1.4,
        toneMapped: false,
      }),
    );
    rim.rotation.x = Math.PI / 2;
    rim.position.set(deckX, 0.02, deckZ);
    root.add(rim);
    const underside = new Mesh(
      new ConeGeometry(LOFT_DECK_RADIUS * 0.94, 5.5, 48),
      new MeshStandardMaterial({ color: "#4a2c63", roughness: 0.9 }),
    );
    underside.rotation.x = Math.PI;
    underside.position.set(deckX, -0.4 - 2.75, deckZ);
    root.add(underside);

    // Bridges to the front hill (level) and the middle hill (a gentle ramp).
    const bridgeTo = (landing: { x: number; z: number; y: number } | null) => {
      if (!landing) return;
      const out = new Vector3(landing.x - deckX, 0, landing.z - deckZ).normalize();
      const start = new Vector3(
        deckX + out.x * (LOFT_DECK_RADIUS - 0.6),
        0,
        deckZ + out.z * (LOFT_DECK_RADIUS - 0.6),
      );
      root.add(makeBridge(start, new Vector3(landing.x, landing.y, landing.z)));
    };
    bridgeTo(front ? { ...front, y: 0 } : null);
    bridgeTo(hills["2"] ? findHillLanding(hills["2"], deckX, deckZ) : null);
    return { root, islands };
  }, [gltf.scene]);
  useEffect(() => {
    const { heights, kinds } = measureIslandGround(world.root);
    setLoftIslandGround(heights, kinds);
  }, [world]);
  const { actions } = useAnimations(gltf.animations, world.islands);
  useEffect(() => {
    Object.values(actions).forEach((action) => action?.reset().play());
  }, [actions]);
  return <primitive object={world.root} />;
}

/** One gamer desk (desk, chair, monitors, PC) per seat on the deck. */
function LoftDeckDesks() {
  const { scene } = useGLTF(LOFT_DESK_MODEL.url);
  const desks = useMemo(
    () =>
      LOFT_DESK_SEATS.map(([seatX, seatZ]) => {
        const desk = scene.clone(true);
        desk.traverse((child) => {
          const mesh = child as THREE.Mesh;
          if (!mesh.isMesh) return;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
        });
        // Turned half round, the chair (at +chair in the model) goes north.
        desk.rotation.y = Math.PI;
        desk.position.set(
          seatX + LOFT_DESK_MODEL.chair[0],
          0,
          seatZ + LOFT_DESK_MODEL.chair[1],
        );
        return desk;
      }),
    [scene],
  );
  return (
    <>
      {desks.map((desk, index) => (
        <primitive key={index} object={desk} />
      ))}
    </>
  );
}

/** A decor model fitted to its size and stood on the deck. */
function LoftDeckProp({ prop }: { prop: LoftDeckProp }) {
  const { scene } = useGLTF(prop.url);
  const model = useMemo(() => {
    const inner = scene.clone(true);
    inner.updateWorldMatrix(true, true);
    const box = new Box3().setFromObject(inner);
    const size = box.getSize(new Vector3());
    const center = box.getCenter(new Vector3());
    const scale = prop.width / Math.max(size.x, size.z);
    inner.scale.setScalar(scale);
    inner.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale);
    inner.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });
    const holder = new Group();
    holder.add(inner);
    holder.position.set(prop.at[0], 0, prop.at[1]);
    holder.rotation.y = prop.turn;
    return holder;
  }, [scene, prop]);
  return <primitive object={model} />;
}

function LoftBackdrop() {
  const snow = useGLTF(LOFT_SNOW_URL).scene;
  const spin = useRef<THREE.Group>(null);
  const snowShell = useMemo(() => snow.clone(true), [snow]);
  useFrame((_, delta) => {
    if (spin.current) spin.current.rotation.y += delta * 0.02;
  });
  return (
    <group>
      <group ref={spin} scale={1.1}>
        {/* The snow shell was built round z -9.72; bring it to the origin. */}
        <primitive object={snowShell} position={[0, 0, 9.72]} />
      </group>
      <Suspense fallback={null}>
        <LoftCloudSky />
        <LoftCloudIslands />
      </Suspense>
      <Suspense fallback={null}>
        <LoftDeckDesks />
        {LOFT_DECK_PROPS.map((prop) => (
          <LoftDeckProp key={prop.key} prop={prop} />
        ))}
      </Suspense>
    </group>
  );
}

/** Loft draws only its sky and islands; the other styles draw the office. */
export const FloorAndWalls = memo(function FloorAndWalls({
  showRemoteOffice = true,
}: {
  showRemoteOffice?: boolean;
}) {
  if (IS_LOFT_STYLE) {
    return (
      <Suspense fallback={null}>
        <LoftBackdrop />
      </Suspense>
    );
  }
  return <OfficeFloorAndWalls showRemoteOffice={showRemoteOffice} />;
});

const OfficeFloorAndWalls = memo(function OfficeFloorAndWalls({
  showRemoteOffice = true,
}: {
  showRemoteOffice?: boolean;
}) {
  const districtWidth = CANVAS_W * SCALE;
  const districtHeight = CANVAS_H * SCALE;
  const localOfficeWidth = LOCAL_OFFICE_CANVAS_WIDTH * SCALE;
  const localOfficeHeight = LOCAL_OFFICE_CANVAS_HEIGHT * SCALE;
  const [districtCenterX, , districtCenterZ] = toWorld(CANVAS_W / 2, CANVAS_H / 2);
  const [localOfficeCenterX, , localOfficeCenterZ] = toWorld(
    LOCAL_OFFICE_CANVAS_WIDTH / 2,
    LOCAL_OFFICE_CANVAS_HEIGHT / 2,
  );
  const [gymZoneCenterX, , roomZoneCenterZ] = toWorld(
    GYM_ROOM_X + GYM_ROOM_WIDTH / 2,
    EAST_WING_ROOM_TOP_Y + EAST_WING_ROOM_HEIGHT / 2,
  );
  const [qaZoneCenterX] = toWorld(
    QA_LAB_X + QA_LAB_WIDTH / 2,
    EAST_WING_ROOM_TOP_Y + EAST_WING_ROOM_HEIGHT / 2,
  );
  const [pathCenterX, , pathCenterZ] = toWorld(
    (CITY_PATH_ZONE.minX + CITY_PATH_ZONE.maxX) / 2,
    (CITY_PATH_ZONE.minY + CITY_PATH_ZONE.maxY) / 2,
  );
  const [, , remoteOfficeCenterZ] = toWorld(
    (REMOTE_OFFICE_ZONE.minX + REMOTE_OFFICE_ZONE.maxX) / 2,
    (REMOTE_OFFICE_ZONE.minY + REMOTE_OFFICE_ZONE.maxY) / 2,
  );
  const gymZoneWidth = Math.max(0, GYM_ROOM_WIDTH * SCALE);
  const qaZoneWidth = Math.max(0, QA_LAB_WIDTH * SCALE);
  const roomZoneHeight = EAST_WING_ROOM_HEIGHT * SCALE;
  const roomFloorInset = 0.08;
  const roomZoneFloorHeight = Math.max(0, roomZoneHeight - roomFloorInset * 2);
  const gymZoneFloorWidth = Math.max(0, gymZoneWidth - roomFloorInset * 2);
  const qaZoneFloorWidth = Math.max(0, qaZoneWidth - roomFloorInset * 2);
  const qaZoneStripeHeight = roomZoneFloorHeight * 0.86;
  const qaZoneStripeWidth = qaZoneFloorWidth * 0.92;
  const remoteOfficeOffsetZ = remoteOfficeCenterZ - localOfficeCenterZ;
  const localNorthWallZ = localOfficeCenterZ - localOfficeHeight / 2;
  const localSouthWallZ = localOfficeCenterZ + localOfficeHeight / 2;
  const localWestWallX = localOfficeCenterX - localOfficeWidth / 2;
  const localEastWallX = localOfficeCenterX + localOfficeWidth / 2;
  const groundCenterX = showRemoteOffice ? districtCenterX : localOfficeCenterX;
  const groundCenterZ = showRemoteOffice ? districtCenterZ : localOfficeCenterZ;
  const groundWidth = showRemoteOffice ? districtWidth : localOfficeWidth;
  const groundHeight = showRemoteOffice ? districtHeight : localOfficeHeight;
  const woodFloor = useMemo(
    () =>
      IS_PACK_STYLE
        ? withRepeat(getCarpetTextures(), 30, 12)
        : withRepeat(getWoodFloorTextures(), 12, 5),
    [],
  );
  const districtConcrete = useMemo(
    () => withRepeat(getConcreteTextures(), 10, 10),
    [],
  );
  const pathGrass = useMemo(() => withRepeat(getGrassTextures(), 14, 2), []);
  const pathConcrete = useMemo(() => withRepeat(getConcreteTextures(), 8, 1), []);
  const gymRubber = useMemo(() => withRepeat(getCarpetTextures(), 6, 4), []);

  // Loft: the office is a floating island, so no district ground under it.
  const showDistrictGround = !IS_LOFT_STYLE || showRemoteOffice;

  return (
    <group visible>
      <mesh
        visible={showDistrictGround}
        position={[groundCenterX, -0.015, groundCenterZ]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[groundWidth, groundHeight, 24, 14]} />
        <meshStandardMaterial
          color="#4d565e"
          map={districtConcrete.map}
          roughnessMap={districtConcrete.roughnessMap}
          normalMap={districtConcrete.normalMap}
          normalScale={[0.6, 0.6]}
          roughness={0.98}
          metalness={0.02}
        />
      </mesh>

      <mesh
        visible={showDistrictGround}
        position={[groundCenterX, -0.012, groundCenterZ]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[groundWidth * 0.95, groundHeight * 0.9]} />
        <meshStandardMaterial
          color="#3d454d"
          map={districtConcrete.map}
          roughnessMap={districtConcrete.roughnessMap}
          normalMap={districtConcrete.normalMap}
          normalScale={[0.6, 0.6]}
          roughness={0.96}
          metalness={0.04}
        />
      </mesh>

      {IS_LOFT_STYLE ? (
        null
      ) : (
        <mesh
          position={[localOfficeCenterX, 0, localOfficeCenterZ]}
          rotation={[-Math.PI / 2, 0, 0]}
          receiveShadow
        >
          <planeGeometry args={[localOfficeWidth, localOfficeHeight, 22, 14]} />
          <meshPhysicalMaterial
            color={OFFICE_SURFACES.floor}
            map={woodFloor.map}
            roughnessMap={woodFloor.roughnessMap}
            normalMap={woodFloor.normalMap}
            {...FLOOR_FINISH}
          />
        </mesh>
      )}

      {showRemoteOffice ? (
        <>
          <mesh
            position={[localOfficeCenterX, 0, localOfficeCenterZ + remoteOfficeOffsetZ]}
            rotation={[-Math.PI / 2, 0, 0]}
            receiveShadow
          >
            <planeGeometry args={[localOfficeWidth, localOfficeHeight, 22, 14]} />
            <meshPhysicalMaterial
              color={OFFICE_SURFACES.floor}
              map={woodFloor.map}
              roughnessMap={woodFloor.roughnessMap}
              normalMap={woodFloor.normalMap}
              {...FLOOR_FINISH}
            />
          </mesh>

          <mesh
            position={[pathCenterX, 0.002, pathCenterZ]}
            rotation={[-Math.PI / 2, 0, 0]}
            receiveShadow
          >
            <planeGeometry
              args={[
                (CITY_PATH_ZONE.maxX - CITY_PATH_ZONE.minX) * SCALE,
                (CITY_PATH_ZONE.maxY - CITY_PATH_ZONE.minY) * SCALE,
              ]}
            />
            <meshStandardMaterial
              color="#9cb87c"
              map={pathGrass.map}
              roughnessMap={pathGrass.roughnessMap}
              normalMap={pathGrass.normalMap}
              normalScale={[0.7, 0.7]}
              roughness={0.96}
              metalness={0.02}
            />
          </mesh>

          <mesh
            position={[pathCenterX, 0.004, pathCenterZ]}
            rotation={[-Math.PI / 2, 0, 0]}
            receiveShadow
          >
            <planeGeometry
              args={[
                (CITY_PATH_ZONE.maxX - CITY_PATH_ZONE.minX) * SCALE * 0.72,
                (CITY_PATH_ZONE.maxY - CITY_PATH_ZONE.minY) * SCALE * 0.26,
              ]}
            />
            <meshStandardMaterial
              color="#d8c5a6"
              map={pathConcrete.map}
              roughnessMap={pathConcrete.roughnessMap}
              normalMap={pathConcrete.normalMap}
              normalScale={[0.5, 0.5]}
              roughness={0.94}
              metalness={0.02}
            />
          </mesh>

          {Array.from({ length: 8 }).map((_, index) => {
            const [wx, , wz] = toWorld(330 + index * 170, 820 + (index % 2 === 0 ? -44 : 44));
            return (
              <mesh key={`garden-bed-${index}`} position={[wx, 0.03, wz]} castShadow receiveShadow>
                <boxGeometry args={[0.58, 0.06, 0.18]} />
                <meshStandardMaterial color="#5d4037" roughness={0.84} metalness={0.06} />
              </mesh>
            );
          })}

          {Array.from({ length: 8 }).map((_, index) => {
            const [wx, , wz] = toWorld(330 + index * 170, 820 + (index % 2 === 0 ? -44 : 44));
            return (
              <PlanterFoliage
                key={`garden-bed-top-${index}`}
                position={[wx, 0.09, wz]}
                spread={1.1}
              />
            );
          })}

          {Array.from({ length: 6 }).map((_, index) => {
            const [wx, , wz] = toWorld(420 + index * 190, 900);
            return (
              <group key={`garden-light-${index}`} position={[wx, 0, wz]}>
                <mesh position={[0, 0.2, 0]} castShadow>
                  <cylinderGeometry args={[0.025, 0.025, 0.4, 10]} />
                  <meshStandardMaterial color="#d7ccc8" roughness={0.62} metalness={0.24} />
                </mesh>
                <mesh position={[0, 0.43, 0]}>
                  <sphereGeometry args={[0.05, 12, 12]} />
                  <meshStandardMaterial color="#fff3cd" emissive="#fff3cd" emissiveIntensity={0.55} />
                </mesh>
              </group>
            );
          })}

          {Array.from({ length: 8 }).map((_, index) => {
            const [wx, , wz] = toWorld(220 + index * 190, 1005);
            return (
              <mesh
                key={`city-light-${index}`}
                position={[wx, 0.18, wz]}
                castShadow
                receiveShadow
              >
                <cylinderGeometry args={[0.04, 0.04, 0.36, 10]} />
                <meshStandardMaterial color="#d7ccc8" roughness={0.6} metalness={0.35} />
              </mesh>
            );
          })}

          {Array.from({ length: 4 }).map((_, index) => {
            const [wx, , wz] = toWorld(250 + index * 430, 955);
            return (
              <mesh key={`city-planter-${index}`} position={[wx, 0.08, wz]} castShadow>
                <boxGeometry args={[0.46, 0.14, 0.26]} />
                <meshStandardMaterial color="#5d4037" roughness={0.86} metalness={0.08} />
              </mesh>
            );
          })}

          {Array.from({ length: 4 }).map((_, index) => {
            const [wx, , wz] = toWorld(250 + index * 430, 955);
            return (
              <PlanterFoliage
                key={`city-planter-top-${index}`}
                position={[wx, 0.19, wz]}
                spread={0.85}
              />
            );
          })}
        </>
      ) : null}

      {!IS_LOFT_STYLE && gymZoneFloorWidth > 0 && roomZoneFloorHeight > 0 ? (
        <>
          <mesh
            position={[gymZoneCenterX, 0.002, roomZoneCenterZ]}
            rotation={[-Math.PI / 2, 0, 0]}
            receiveShadow
          >
            <planeGeometry args={[gymZoneFloorWidth, roomZoneFloorHeight]} />
            <meshStandardMaterial
              color="#40464f"
              map={gymRubber.map}
              roughnessMap={gymRubber.roughnessMap}
              normalMap={gymRubber.normalMap}
              normalScale={[0.5, 0.5]}
              roughness={0.98}
              metalness={0.02}
            />
          </mesh>
          {showRemoteOffice ? (
            <mesh
              position={[gymZoneCenterX, 0.002, roomZoneCenterZ + remoteOfficeOffsetZ]}
              rotation={[-Math.PI / 2, 0, 0]}
              receiveShadow
            >
              <planeGeometry args={[gymZoneFloorWidth, roomZoneFloorHeight]} />
              <meshStandardMaterial
                color="#40464f"
                map={gymRubber.map}
                roughnessMap={gymRubber.roughnessMap}
                normalMap={gymRubber.normalMap}
                normalScale={[0.5, 0.5]}
                roughness={0.98}
                metalness={0.02}
              />
            </mesh>
          ) : null}
        </>
      ) : null}

      {!IS_LOFT_STYLE && qaZoneFloorWidth > 0 && roomZoneFloorHeight > 0 ? (
        <>
          <mesh
            position={[qaZoneCenterX, 0.003, roomZoneCenterZ]}
            rotation={[-Math.PI / 2, 0, 0]}
            receiveShadow
          >
            <planeGeometry args={[qaZoneFloorWidth, roomZoneFloorHeight]} />
            <meshStandardMaterial
              color="#12091d"
              roughness={0.92}
              metalness={0.08}
            />
          </mesh>
          {showRemoteOffice ? (
            <mesh
              position={[qaZoneCenterX, 0.003, roomZoneCenterZ + remoteOfficeOffsetZ]}
              rotation={[-Math.PI / 2, 0, 0]}
              receiveShadow
            >
              <planeGeometry args={[qaZoneFloorWidth, roomZoneFloorHeight]} />
              <meshStandardMaterial
                color="#12091d"
                roughness={0.92}
                metalness={0.08}
              />
            </mesh>
          ) : null}
          <mesh
            position={[qaZoneCenterX, 0.004, roomZoneCenterZ]}
            rotation={[-Math.PI / 2, 0, 0]}
            receiveShadow
          >
            <planeGeometry args={[qaZoneFloorWidth * 0.96, roomZoneFloorHeight * 0.88]} />
            <meshStandardMaterial
              color="#170d28"
              roughness={0.86}
              metalness={0.12}
            />
          </mesh>
          {showRemoteOffice ? (
            <mesh
              position={[qaZoneCenterX, 0.004, roomZoneCenterZ + remoteOfficeOffsetZ]}
              rotation={[-Math.PI / 2, 0, 0]}
              receiveShadow
            >
              <planeGeometry args={[qaZoneFloorWidth * 0.96, roomZoneFloorHeight * 0.88]} />
              <meshStandardMaterial
                color="#170d28"
                roughness={0.86}
                metalness={0.12}
              />
            </mesh>
          ) : null}
          {Array.from({ length: 7 }).map((_, index) => {
            const offsetX =
              qaZoneCenterX - qaZoneFloorWidth * 0.38 + index * (qaZoneFloorWidth / 7);
            return (
              <group key={`qa-vertical-group-${index}`}>
                <mesh
                  key={`qa-vertical-local-${index}`}
                  position={[offsetX, 0.006, roomZoneCenterZ]}
                  rotation={[-Math.PI / 2, 0, 0]}
                >
                  <planeGeometry args={[0.015, qaZoneStripeHeight]} />
                  <meshStandardMaterial
                    color="#0b0614"
                    emissive="#7c3aed"
                    emissiveIntensity={1.6}
                    transparent
                    opacity={0.34}
                  />
                </mesh>
                {showRemoteOffice ? (
                  <mesh
                    key={`qa-vertical-remote-${index}`}
                    position={[offsetX, 0.006, roomZoneCenterZ + remoteOfficeOffsetZ]}
                    rotation={[-Math.PI / 2, 0, 0]}
                  >
                    <planeGeometry args={[0.015, qaZoneStripeHeight]} />
                    <meshStandardMaterial
                      color="#0b0614"
                      emissive="#7c3aed"
                      emissiveIntensity={1.6}
                      transparent
                      opacity={0.34}
                    />
                  </mesh>
                ) : null}
              </group>
            );
          })}
          {Array.from({ length: 12 }).map((_, index) => {
            const z =
              roomZoneCenterZ -
              qaZoneStripeHeight / 2 +
              index * (qaZoneStripeHeight / 11);
            return (
              <group key={`qa-horizontal-group-${index}`}>
                <mesh
                  key={`qa-horizontal-local-${index}`}
                  position={[qaZoneCenterX, 0.006, z]}
                  rotation={[-Math.PI / 2, 0, 0]}
                >
                  <planeGeometry args={[qaZoneStripeWidth, 0.012]} />
                  <meshStandardMaterial
                    color="#04080d"
                    emissive="#38bdf8"
                    emissiveIntensity={1.6}
                    transparent
                    opacity={index % 3 === 0 ? 0.28 : 0.12}
                  />
                </mesh>
                {showRemoteOffice ? (
                  <mesh
                    key={`qa-horizontal-remote-${index}`}
                    position={[qaZoneCenterX, 0.006, z + remoteOfficeOffsetZ]}
                    rotation={[-Math.PI / 2, 0, 0]}
                  >
                    <planeGeometry args={[qaZoneStripeWidth, 0.012]} />
                    <meshStandardMaterial
                      color="#04080d"
                      emissive="#38bdf8"
                      emissiveIntensity={1.6}
                      transparent
                      opacity={index % 3 === 0 ? 0.28 : 0.12}
                    />
                  </mesh>
                ) : null}
              </group>
            );
          })}
        </>
      ) : null}

      {IS_LOFT_STYLE ? null : (
        <PerimeterWall
          center={[localOfficeCenterX, localNorthWallZ]}
          length={localOfficeWidth}
          axis="x"
        />
      )}
      {showRemoteOffice ? (
        <PerimeterWall
          center={[localOfficeCenterX, localNorthWallZ + remoteOfficeOffsetZ]}
          length={localOfficeWidth}
          axis="x"
        />
      ) : null}
      {IS_LOFT_STYLE ? null : (
        <PerimeterWall
          center={[localOfficeCenterX, localSouthWallZ]}
          length={localOfficeWidth}
          axis="x"
        />
      )}
      {showRemoteOffice ? (
        <PerimeterWall
          center={[localOfficeCenterX, localSouthWallZ + remoteOfficeOffsetZ]}
          length={localOfficeWidth}
          axis="x"
        />
      ) : null}
      {IS_LOFT_STYLE ? null : (
        <PerimeterWall
          center={[localWestWallX, localOfficeCenterZ]}
          length={localOfficeHeight}
          axis="z"
        />
      )}
      {showRemoteOffice ? (
        <PerimeterWall
          center={[localWestWallX, localOfficeCenterZ + remoteOfficeOffsetZ]}
          length={localOfficeHeight}
          axis="z"
        />
      ) : null}
      {IS_LOFT_STYLE ? null : (
        <PerimeterWall
          center={[localEastWallX, localOfficeCenterZ]}
          length={localOfficeHeight}
          axis="z"
        />
      )}
      {showRemoteOffice ? (
        <PerimeterWall
          center={[localEastWallX, localOfficeCenterZ + remoteOfficeOffsetZ]}
          length={localOfficeHeight}
          axis="z"
        />
      ) : null}

      {IS_LOFT_STYLE ? null : (
        <mesh position={[localOfficeCenterX, 0.03, localNorthWallZ + 0.04]}>
          <boxGeometry args={[localOfficeWidth, 0.06, 0.04]} />
          <meshStandardMaterial color="#14151a" roughness={0.85} metalness={0.1} />
        </mesh>
      )}
      {showRemoteOffice ? (
        <mesh position={[localOfficeCenterX, 0.03, localNorthWallZ + 0.04 + remoteOfficeOffsetZ]}>
          <boxGeometry args={[localOfficeWidth, 0.06, 0.04]} />
          <meshStandardMaterial color="#14151a" roughness={0.85} metalness={0.1} />
        </mesh>
      ) : null}
      {IS_LOFT_STYLE ? null : (
        <mesh position={[localOfficeCenterX, 0.03, localSouthWallZ - 0.04]}>
          <boxGeometry args={[localOfficeWidth, 0.06, 0.04]} />
          <meshStandardMaterial color="#14151a" roughness={0.85} metalness={0.1} />
        </mesh>
      )}
      {showRemoteOffice ? (
        <mesh position={[localOfficeCenterX, 0.03, localSouthWallZ - 0.04 + remoteOfficeOffsetZ]}>
          <boxGeometry args={[localOfficeWidth, 0.06, 0.04]} />
          <meshStandardMaterial color="#14151a" roughness={0.85} metalness={0.1} />
        </mesh>
      ) : null}
      {IS_LOFT_STYLE ? null : (
        <mesh position={[localWestWallX + 0.04, 0.03, localOfficeCenterZ]}>
          <boxGeometry args={[0.04, 0.06, localOfficeHeight]} />
          <meshStandardMaterial color="#14151a" roughness={0.85} metalness={0.1} />
        </mesh>
      )}
      {showRemoteOffice ? (
        <mesh position={[localWestWallX + 0.04, 0.03, localOfficeCenterZ + remoteOfficeOffsetZ]}>
          <boxGeometry args={[0.04, 0.06, localOfficeHeight]} />
          <meshStandardMaterial color="#14151a" roughness={0.85} metalness={0.1} />
        </mesh>
      ) : null}
      {IS_LOFT_STYLE ? null : (
        <mesh position={[localEastWallX - 0.04, 0.03, localOfficeCenterZ]}>
          <boxGeometry args={[0.04, 0.06, localOfficeHeight]} />
          <meshStandardMaterial color="#14151a" roughness={0.85} metalness={0.1} />
        </mesh>
      )}
      {showRemoteOffice ? (
        <mesh position={[localEastWallX - 0.04, 0.03, localOfficeCenterZ + remoteOfficeOffsetZ]}>
          <boxGeometry args={[0.04, 0.06, localOfficeHeight]} />
          <meshStandardMaterial color="#14151a" roughness={0.85} metalness={0.1} />
        </mesh>
      ) : null}
    </group>
  );
});

/** Loft has no walls to hang pictures on. */
export const WallPictures = memo(function WallPictures({
  showRemoteOffice = true,
}: {
  showRemoteOffice?: boolean;
}) {
  if (IS_LOFT_STYLE) return null;
  return <OfficeWallPictures showRemoteOffice={showRemoteOffice} />;
});

const OfficeWallPictures = memo(function OfficeWallPictures({
  showRemoteOffice = true,
}: {
  showRemoteOffice?: boolean;
}) {
  const localWidth = LOCAL_OFFICE_CANVAS_WIDTH * SCALE;
  const localHeight = LOCAL_OFFICE_CANVAS_HEIGHT * SCALE;
  const [localCenterX, , localCenterZ] = toWorld(
    LOCAL_OFFICE_CANVAS_WIDTH / 2,
    LOCAL_OFFICE_CANVAS_HEIGHT / 2,
  );
  const northZ = localCenterZ - localHeight / 2 + 0.07;
  const southZ = localCenterZ + localHeight / 2 - 0.07;
  const westX = localCenterX - localWidth / 2 + 0.07;
  const eastX = localCenterX + localWidth / 2 - 0.07;
  const pictureY = 0.64;
  const [localFlagPoleX, , localFlagPoleZ] = toWorld(
    180,
    LOCAL_OFFICE_CANVAS_HEIGHT - 110,
  );
  const [remoteFlagPoleX, , remoteFlagPoleZ] = toWorld(
    180,
    REMOTE_OFFICE_ZONE.maxY - 110,
  );
  const localFlagPolePosition: [number, number, number] = [localFlagPoleX, 0, localFlagPoleZ];
  const remoteFlagPolePosition: [number, number, number] = [
    remoteFlagPoleX,
    0,
    remoteFlagPoleZ,
  ];

  return (
    <group>
      <OfficeFlagPole
        position={localFlagPolePosition}
        rotY={0.32}
        art={<UsaFlagArt />}
      />
      {showRemoteOffice ? (
        <OfficeFlagPole
          position={remoteFlagPolePosition}
          rotY={0.32}
          art={<BrazilFlagArt />}
        />
      ) : null}

      <FramedPicture
        position={[localCenterX - 7.5, pictureY, northZ]}
        rotY={0}
        w={0.58}
        h={0.42}
        frameColor="#1a0e06"
        bgColor="#f8f4ec"
        art={
          <>
            <mesh position={[-0.12, 0.07, 0]}>
              <planeGeometry args={[0.22, 0.14]} />
              <meshBasicMaterial color="#c0392b" />
            </mesh>
            <mesh position={[0.09, 0.07, 0]}>
              <planeGeometry args={[0.18, 0.14]} />
              <meshBasicMaterial color="#2980b9" />
            </mesh>
            <mesh position={[0.04, -0.07, 0]}>
              <planeGeometry args={[0.26, 0.12]} />
              <meshBasicMaterial color="#f39c12" />
            </mesh>
            <mesh position={[0, 0, 0.001]}>
              <planeGeometry args={[0.006, 0.3]} />
              <meshBasicMaterial color="#1c1008" />
            </mesh>
            <mesh position={[0, 0.01, 0.001]}>
              <planeGeometry args={[0.4, 0.006]} />
              <meshBasicMaterial color="#1c1008" />
            </mesh>
          </>
        }
      />

      <FramedPicture
        position={[localCenterX - 1.5, pictureY, northZ]}
        rotY={0}
        w={0.64}
        h={0.4}
        frameColor="#2a1a0a"
        bgColor="#a8d8f0"
        art={
          <>
            <mesh position={[0, 0.08, 0]}>
              <planeGeometry args={[0.56, 0.1]} />
              <meshBasicMaterial color="#6ab8e8" />
            </mesh>
            <mesh position={[0.18, 0.09, 0.001]}>
              <circleGeometry args={[0.038, 12]} />
              <meshBasicMaterial color="#f8d060" />
            </mesh>
            <mesh position={[0, 0, 0.001]}>
              <planeGeometry args={[0.56, 0.1]} />
              <meshBasicMaterial color="#7ab870" />
            </mesh>
            <mesh position={[-0.12, -0.04, 0.002]}>
              <planeGeometry args={[0.28, 0.1]} />
              <meshBasicMaterial color="#5a9a58" />
            </mesh>
            <mesh position={[0, -0.1, 0.001]}>
              <planeGeometry args={[0.56, 0.08]} />
              <meshBasicMaterial color="#8b6348" />
            </mesh>
          </>
        }
      />

      <FramedPicture
        position={[localCenterX + 4, pictureY, northZ]}
        rotY={0}
        w={0.5}
        h={0.42}
        frameColor="#1a0e06"
        bgColor="#f0d090"
        art={
          <>
            <mesh position={[0, 0.07, 0]}>
              <planeGeometry args={[0.4, 0.12]} />
              <meshBasicMaterial color="#e07820" />
            </mesh>
            <mesh position={[0, -0.02, 0]}>
              <planeGeometry args={[0.4, 0.09]} />
              <meshBasicMaterial color="#c0403a" />
            </mesh>
            <mesh position={[0, -0.1, 0]}>
              <planeGeometry args={[0.4, 0.08]} />
              <meshBasicMaterial color="#4a2870" />
            </mesh>
          </>
        }
      />

      <FramedPicture
        position={[localCenterX + 8.5, pictureY, northZ]}
        rotY={0}
        w={0.55}
        h={0.38}
        frameColor="#262626"
        bgColor="#101820"
        art={
          <>
            {([-0.11, -0.05, 0.01, 0.07, 0.12] as const).map((y, index) => (
              <mesh
                key={index}
                position={[index % 2 === 0 ? -0.04 : 0.02, y, 0]}
              >
                <planeGeometry args={[0.22 + (index % 3) * 0.07, 0.012]} />
                <meshBasicMaterial
                  color={
                    ["#22d3ee", "#a78bfa", "#4ade80", "#f472b6", "#fb923c"][
                      index
                    ]
                  }
                />
              </mesh>
            ))}
            <mesh position={[0.17, 0.12, 0]}>
              <circleGeometry args={[0.018, 10]} />
              <meshBasicMaterial color="#22d3ee" />
            </mesh>
          </>
        }
      />

      <FramedPicture
        position={[localCenterX - 5.5, pictureY, southZ]}
        rotY={Math.PI}
        w={0.6}
        h={0.4}
        frameColor="#1c1008"
        bgColor="#e8e0f0"
        art={
          <>
            <mesh position={[-0.14, 0.06, 0]}>
              <planeGeometry args={[0.2, 0.22]} />
              <meshBasicMaterial color="#7b68ee" />
            </mesh>
            <mesh position={[0.06, 0.04, 0]}>
              <planeGeometry args={[0.26, 0.18]} />
              <meshBasicMaterial color="#20b2aa" />
            </mesh>
            <mesh position={[-0.05, -0.1, 0]}>
              <planeGeometry args={[0.32, 0.1]} />
              <meshBasicMaterial color="#ff7f50" />
            </mesh>
          </>
        }
      />

      <FramedPicture
        position={[localCenterX, pictureY, southZ]}
        rotY={Math.PI}
        w={0.5}
        h={0.36}
        frameColor="#0a0a12"
        bgColor="#0a0a12"
        art={
          <>
            {([0, 1, 2, 3, 4, 5] as const).map((index) => (
              <mesh key={index} position={[-0.17 + index * 0.068, 0, 0]}>
                <planeGeometry args={[0.052, 0.26]} />
                <meshBasicMaterial
                  color={
                    [
                      "#ef4444",
                      "#f97316",
                      "#eab308",
                      "#22c55e",
                      "#3b82f6",
                      "#a855f7",
                    ][index]
                  }
                />
              </mesh>
            ))}
          </>
        }
      />

      <FramedPicture
        position={[localCenterX + 5.5, pictureY, southZ]}
        rotY={Math.PI}
        w={0.46}
        h={0.42}
        frameColor="#2a2008"
        bgColor="#d4c8a8"
        art={
          <>
            <mesh position={[0, 0.02, 0]}>
              <boxGeometry args={[0.1, 0.14, 0.001]} />
              <meshBasicMaterial color="#2a1a0a" />
            </mesh>
            <mesh position={[0, 0.13, 0]}>
              <circleGeometry args={[0.04, 14]} />
              <meshBasicMaterial color="#2a1a0a" />
            </mesh>
            <mesh position={[-0.03, -0.09, 0]}>
              <boxGeometry args={[0.035, 0.1, 0.001]} />
              <meshBasicMaterial color="#2a1a0a" />
            </mesh>
            <mesh position={[0.03, -0.09, 0]}>
              <boxGeometry args={[0.035, 0.1, 0.001]} />
              <meshBasicMaterial color="#2a1a0a" />
            </mesh>
          </>
        }
      />

      <FramedPicture
        position={[westX, pictureY, localCenterZ - 3.5]}
        rotY={-Math.PI / 2}
        w={0.52}
        h={0.4}
        frameColor="#1c1008"
        bgColor="#f0c840"
        art={
          <>
            {([0, Math.PI / 3, -Math.PI / 3] as const).map(
              (rotation, index) => (
                <mesh
                  key={index}
                  position={[0, 0, 0]}
                  rotation={[0, 0, rotation]}
                >
                  <boxGeometry args={[0.08, 0.28, 0.001]} />
                  <meshBasicMaterial color="#c84020" />
                </mesh>
              ),
            )}
          </>
        }
      />

      <FramedPicture
        position={[westX, pictureY, localCenterZ + 2.5]}
        rotY={-Math.PI / 2}
        w={0.58}
        h={0.44}
        frameColor="#102040"
        bgColor="#1a3a6a"
        art={
          <>
            {([-0.14, -0.07, 0, 0.07, 0.14] as const).map((x, index) => (
              <mesh key={`bv${index}`} position={[x, 0, 0]}>
                <planeGeometry args={[0.004, 0.34]} />
                <meshBasicMaterial color="#4080c0" transparent opacity={0.5} />
              </mesh>
            ))}
            {([-0.12, -0.06, 0, 0.06, 0.12] as const).map((y, index) => (
              <mesh key={`bh${index}`} position={[0, y, 0]}>
                <planeGeometry args={[0.42, 0.004]} />
                <meshBasicMaterial color="#4080c0" transparent opacity={0.5} />
              </mesh>
            ))}
            <mesh position={[-0.05, 0.04, 0.001]}>
              <planeGeometry args={[0.16, 0.12]} />
              <meshBasicMaterial color="#4080c0" transparent opacity={0.3} />
            </mesh>
            <mesh position={[0.1, -0.05, 0.001]}>
              <planeGeometry args={[0.12, 0.1]} />
              <meshBasicMaterial color="#4080c0" transparent opacity={0.3} />
            </mesh>
          </>
        }
      />

      <FramedPicture
        position={[eastX, pictureY, localCenterZ - 2.5]}
        rotY={Math.PI / 2}
        w={0.56}
        h={0.42}
        frameColor="#1c1008"
        bgColor="#1a2840"
        art={
          <>
            {([0.12, 0.04, -0.04, -0.12] as const).map((y, index) => (
              <mesh key={index} position={[0, y, 0]}>
                <planeGeometry args={[0.44, 0.03 + index * 0.008]} />
                <meshBasicMaterial
                  color={["#60a0f8", "#4080d8", "#3060b8", "#205090"][index]}
                />
              </mesh>
            ))}
          </>
        }
      />

      <FramedPicture
        position={[eastX, pictureY, localCenterZ + 3.5]}
        rotY={Math.PI / 2}
        w={0.48}
        h={0.44}
        frameColor="#2a1a0a"
        bgColor="#f8f4e8"
        art={
          <>
            <mesh position={[0, -0.06, 0]}>
              <boxGeometry args={[0.018, 0.18, 0.001]} />
              <meshBasicMaterial color="#3a6a2a" />
            </mesh>
            <mesh position={[-0.07, 0.04, 0.001]} rotation={[0, 0, 0.4]}>
              <boxGeometry args={[0.12, 0.06, 0.001]} />
              <meshBasicMaterial color="#4a8a38" />
            </mesh>
            <mesh position={[0.07, 0.02, 0.001]} rotation={[0, 0, -0.4]}>
              <boxGeometry args={[0.12, 0.06, 0.001]} />
              <meshBasicMaterial color="#5aa042" />
            </mesh>
            <mesh position={[0, 0.1, 0.001]}>
              <boxGeometry args={[0.08, 0.1, 0.001]} />
              <meshBasicMaterial color="#48904a" />
            </mesh>
            <mesh position={[0, -0.14, 0.001]}>
              <boxGeometry args={[0.1, 0.05, 0.001]} />
              <meshBasicMaterial color="#b86040" />
            </mesh>
          </>
        }
      />

      {null}
    </group>
  );
});
