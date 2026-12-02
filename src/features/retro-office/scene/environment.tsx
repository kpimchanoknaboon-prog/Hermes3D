"use client";

import { IS_LOFT_STYLE, IS_PACK_STYLE, OFFICE_SURFACES } from "@/features/retro-office/core/officeStyle";
import { useGLTF } from "@react-three/drei";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { useFrame } from "@react-three/fiber";
import { memo, Suspense, useEffect, useMemo, useRef, type ReactNode } from "react";
import type * as THREE from "three";
import {
  AdditiveBlending,
  AnimationMixer,
  Box3,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Float32BufferAttribute,
  TubeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  PointLight,
  Raycaster,
  RepeatWrapping,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector3,
} from "three";
import {
  LOFT_CAMERA_XZ,
  LOFT_DECK_CENTER,
  LOFT_DECK_RADIUS,
  LOFT_LAMP_ANGLES,
  LOFT_LAMP_RING,
  LOFT_DESK_SEATS,
  LOFT_DESK_SPAN,
  LOFT_ISLANDS_CENTER,
  LOFT_ISLANDS_WIDTH,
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

/** The cloud station's own sky sphere, behind everything, centred on the scene. */
function buildLoftSky(scene: THREE.Object3D): THREE.Object3D {
  const copy = scene;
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
  copy.position.set(-SKY_CENTER[0] * SKY_SCALE, -SKY_CENTER[1] * SKY_SCALE, -SKY_CENTER[2] * SKY_SCALE);
  copy.scale.setScalar(SKY_SCALE);
  return copy;
}

const isSkyMesh = (mesh: THREE.Mesh) =>
  (mesh.material as THREE.Material | undefined)?.name === "sky_MAT";
const isHillMesh = (mesh: THREE.Mesh) =>
  (mesh.material as THREE.Material | undefined)?.name === "hills_MAT";
/** False when the mesh or any parent is hidden (e.g. the model's replaced bridge). */
const isShown = (object: THREE.Object3D) => {
  for (let node: THREE.Object3D | null = object; node; node = node.parent) {
    if (!node.visible) return false;
  }
  return true;
};
/** Things agents may pass under or that move: not obstacles on the ground. */
const isLooseMesh = (mesh: THREE.Mesh) => {
  if ((mesh as unknown as { isSkinnedMesh?: boolean }).isSkinnedMesh) return true; // fish
  if (mesh.userData.passUnder) return true; // arch tops: walked under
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
    if (!mesh.isMesh || isSkyMesh(mesh) || isLooseMesh(mesh) || !isShown(mesh)) return;
    targets.push(mesh);
  });
  const heights = new Float32Array(ISLAND_COLS * ISLAND_ROWS).fill(Number.NaN);
  const kinds = new Uint8Array(ISLAND_COLS * ISLAND_ROWS);
  const raycaster = new Raycaster();
  const origin = new Vector3();
  const down = new Vector3(0, -1, 0);
  const normal = new Vector3();
  // Debug: why a cell under something is not ground, `window.__loftMiss`.
  const misses: Record<string, string> = {};
  (globalThis as { __loftMiss?: unknown }).__loftMiss = misses;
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
      if (!isDeck && !object.userData.roam && !isHillMesh(object)) {
        misses[`${column},${row}`] = object.name || object.parent?.name || "?";
        continue;
      }
      normal.copy(hit.face.normal).transformDirection(object.matrixWorld);
      // Bridges may be ramps (rails keep agents on them).
      if (normal.y < (object.userData.railed ? 0.55 : 0.7)) {
        misses[`${column},${row}`] = `steep ${normal.y.toFixed(2)} ${object.name}`;
        continue;
      }
      const index = row * ISLAND_COLS + column;
      heights[index] = hit.point.y;
      // 1 hill top, 2 work island, 3 walkway round a hill, 4 bridge (3/4 have rails).
      const railed = Boolean(object.userData.railed);
      kinds[index] = isDeck ? (railed ? 4 : 2) : railed ? 3 : 1;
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

const WOOD_PLANK = new MeshStandardMaterial({ color: "#b98a62", roughness: 0.8 });
const WOOD_DARK = new MeshStandardMaterial({ color: "#7c5640", roughness: 0.85 });
const ROPE = new MeshStandardMaterial({ color: "#efe4d2", roughness: 0.95 });
const GOLD = new MeshStandardMaterial({ color: "#e2bf72", metalness: 0.75, roughness: 0.3 });
const PLUM = new MeshStandardMaterial({ color: "#4a3560", roughness: 0.6 });
const STAR_GLOW = new MeshStandardMaterial({
  color: "#fff2c4",
  emissive: "#ffd98a",
  emissiveIntensity: 2.2,
  toneMapped: false,
});
const CRYSTAL = new MeshStandardMaterial({
  color: "#cdb8ff",
  emissive: "#a98cff",
  emissiveIntensity: 0.9,
  roughness: 0.15,
  metalness: 0.1,
  transparent: true,
  opacity: 0.88,
});

const BRIDGE_WIDTH = 1.9;

/** A soft round glow texture for sprites (drawn once). */
let glowTexture: THREE.Texture | null = null;
function getGlowTexture(): THREE.Texture {
  if (glowTexture) return glowTexture;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255,240,200,1)");
  gradient.addColorStop(0.35, "rgba(255,215,160,0.45)");
  gradient.addColorStop(1, "rgba(255,200,150,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  glowTexture = new CanvasTexture(canvas);
  glowTexture.colorSpace = SRGBColorSpace;
  return glowTexture;
}

/** Dark night-sky texture with star dots, for the clouds under the work island. */
let starryTexture: THREE.Texture | null = null;
function getStarryTexture(): THREE.Texture {
  if (starryTexture) return starryTexture;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const context = canvas.getContext("2d")!;
  context.fillStyle = "#170d2a";
  context.fillRect(0, 0, 256, 128);
  // Fixed pseudo-random dots so every load looks the same.
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let index = 0; index < 140; index += 1) {
    const radius = random() < 0.85 ? 0.8 + random() * 0.9 : 1.8 + random() * 1.2;
    context.fillStyle = random() < 0.7 ? "#fff6e8" : "#d9c8ff";
    context.beginPath();
    context.arc(random() * 256, random() * 128, radius, 0, Math.PI * 2);
    context.fill();
  }
  starryTexture = new CanvasTexture(canvas);
  starryTexture.colorSpace = SRGBColorSpace;
  starryTexture.wrapS = starryTexture.wrapT = RepeatWrapping;
  return starryTexture;
}

/** A flat five-point star, centred, facing +z. */
function makeStarGeometry(outer: number, inner: number, depth: number) {
  const shape = new Shape();
  for (let point = 0; point < 10; point += 1) {
    const angle = Math.PI / 2 + (point * Math.PI) / 5;
    const radius = point % 2 === 0 ? outer : inner;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (point === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geometry = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: depth * 0.4,
    bevelSize: outer * 0.08,
    bevelSegments: 1,
  });
  geometry.center();
  return geometry;
}

const shadowed = <T extends THREE.Object3D>(object: T, cast = true): T => {
  object.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
  });
  return object;
};

/** Parts taken from the cloud station's own rope bridge, to build ours alike. */
type BridgeKit = {
  /** One original plank, as a unit box: x across, y up, z along, centred. */
  plank: THREE.BufferGeometry;
  plankMaterial: THREE.Material | THREE.Material[];
  /** The original rope's colour: a material and the uv of its rope texel. */
  ropeMaterial: THREE.Material | THREE.Material[];
  ropeUv: [number, number];
};

/** The original bridge's first plank and rope, from the loaded islands. */
function findBridgeKit(root: THREE.Object3D): BridgeKit | null {
  let plankMesh: THREE.Mesh | null = null;
  let ropeMesh: THREE.Mesh | null = null;
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    let chain = "";
    for (let node: THREE.Object3D | null = mesh; node; node = node.parent) chain += ` ${node.name}`;
    if (!plankMesh && /bridgePlanks/.test(chain)) plankMesh = mesh;
    if (!ropeMesh && /\brope\d/.test(chain) && / ropes /.test(`${chain} `)) ropeMesh = mesh;
  });
  if (!plankMesh || !ropeMesh) return null;
  const plankSource = plankMesh as THREE.Mesh;
  const ropeSource = ropeMesh as THREE.Mesh;
  // The plank is a turned box: find its edges from one corner.
  const position = plankSource.geometry.getAttribute("position");
  const corners: Vector3[] = [];
  for (let index = 0; index < position.count; index += 1) {
    const point = new Vector3().fromBufferAttribute(position, index);
    if (!corners.some((corner) => corner.distanceToSquared(point) < 1e-8)) corners.push(point);
  }
  if (corners.length !== 8) return null;
  const center = corners.reduce((sum, corner) => sum.add(corner), new Vector3()).multiplyScalar(1 / 8);
  // The box's three edges from one corner: the nearest corners at right
  // angles to each other (the others are across face diagonals).
  const fromCorner = corners
    .slice(1)
    .map((corner) => corner.clone().sub(corners[0]))
    .sort((one, two) => one.length() - two.length());
  const edges: Vector3[] = [];
  for (const vector of fromCorner) {
    const direction = vector.clone().normalize();
    if (edges.every((edge) => Math.abs(edge.clone().normalize().dot(direction)) < 0.2)) edges.push(vector);
    if (edges.length === 3) break;
  }
  if (edges.length !== 3) return null;
  const [thick, depth, wide] = edges.map((edge) => edge.length());
  const up = edges[0].clone().normalize();
  if (up.y < 0) up.negate();
  const across = edges[2].clone().normalize();
  across.addScaledVector(up, -across.dot(up)).normalize();
  const along = new Vector3().crossVectors(across, up).normalize();
  const basis = new Matrix4().makeBasis(across, up, along).setPosition(center);
  const plank = plankSource.geometry.clone();
  plank.applyMatrix4(basis.invert());
  plank.scale(1 / wide, 1 / thick, 1 / depth);
  plank.computeVertexNormals();
  const uv = ropeSource.geometry.getAttribute("uv");
  return {
    plank,
    plankMaterial: plankSource.material,
    ropeMaterial: ropeSource.material,
    // A texel from the middle of the rope (its first vertices sit at uv 0,0).
    ropeUv: uv ? [uv.getX(uv.count >> 1), uv.getY(uv.count >> 1)] : [0, 0],
  };
}

/** A tube along points, all of it the rope's colour (one texel of the atlas). */
function makeRope(
  points: Vector3[],
  radius: number,
  kit: BridgeKit | null,
  closed = false,
): THREE.Mesh {
  const geometry = new TubeGeometry(new CatmullRomCurve3(points, closed), points.length * 3, radius, 5, closed);
  const rope = paintedWithKit(geometry, kit, ROPE);
  rope.name = "rope";
  return rope;
}

/** A mesh in the original rope's dark purple (or the fallback material). */
function paintedWithKit(
  geometry: THREE.BufferGeometry,
  kit: BridgeKit | null,
  fallback: THREE.Material,
): THREE.Mesh {
  if (!kit) return new Mesh(geometry, fallback);
  const uv = geometry.getAttribute("uv");
  for (let index = 0; index < uv.count; index += 1) uv.setXY(index, kit.ropeUv[0], kit.ropeUv[1]);
  return new Mesh(geometry, kit.ropeMaterial);
}

/** Repeatable "random" 0..1 per index, so a bridge looks the same every load. */
const jitter = (index: number, salt: number) => {
  const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
};

/**
 * A hanging rope bridge from landing a to landing b (AO, 3 Dec 2026: like the
 * cloud station's own): it sags in the middle, planks float apart, each a
 * little turned, ropes sag along both sides with hangers down to the planks.
 * The planks are the original's (same wood); an invisible strip just on their
 * tops is what agents walk on, so they go down and up the sag on the wood.
 */
function makeBridge(a: Vector3, b: Vector3, kit: BridgeKit | null): THREE.Group {
  const bridge = new Group();
  const along = new Vector3(b.x - a.x, 0, b.z - a.z);
  const run = along.length();
  along.normalize();
  const side = new Vector3(-along.z, 0, along.x);
  // Sag in the middle, but never so much that an end gets too steep to walk.
  const rise = Math.abs(b.y - a.y);
  const sag = Math.max(0, Math.min(0.55, 0.07 * run, (0.85 * run - rise) / 4));
  const reach = 0.4; // flat bit reaching onto each island
  /** The walk's centre at s (0 = a, run = b), its top surface. */
  const pathAt = (s: number) => {
    const t = Math.min(1, Math.max(0, s / run));
    const y = a.y + (b.y - a.y) * t - sag * 4 * t * (1 - t);
    return new Vector3(a.x + along.x * s, y, a.z + along.z * s);
  };
  const start = -reach;
  const end = run + reach;
  const total = end - start;

  // The walk: an invisible strip on top of the planks.
  const halfWalk = BRIDGE_WIDTH / 2 - 0.12;
  const segments = Math.max(8, Math.ceil(total / 0.2));
  const positions: number[] = [];
  const indices: number[] = [];
  for (let index = 0; index <= segments; index += 1) {
    const point = pathAt(start + (index / segments) * total);
    positions.push(point.x + side.x * halfWalk, point.y, point.z + side.z * halfWalk);
    positions.push(point.x - side.x * halfWalk, point.y, point.z - side.z * halfWalk);
    if (index < segments) {
      const l = index * 2;
      indices.push(l, l + 2, l + 1, l + 1, l + 2, l + 3);
    }
  }
  const walkGeometry = new BufferGeometry();
  walkGeometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  walkGeometry.setIndex(indices);
  walkGeometry.computeVertexNormals();
  const walk = new Mesh(walkGeometry, new MeshBasicMaterial({ visible: false }));
  walk.name = "bridgeWalk";
  walk.userData.walkable = true;
  walk.userData.railed = true;
  bridge.add(walk);

  // Planks, floating a little apart, each a little turned.
  const plankDepth = 0.34;
  const plankThick = 0.1;
  let s = start + 0.05;
  let index = 0;
  const target = new Vector3();
  while (s + plankDepth <= end) {
    const centre = s + plankDepth / 2;
    const middle = pathAt(centre);
    const ahead = pathAt(centre + 0.05);
    const width = BRIDGE_WIDTH * (0.9 + jitter(index, 1) * 0.1);
    const plank = kit
      ? new Mesh(kit.plank, kit.plankMaterial)
      : new Mesh(new BoxGeometry(1, 1, 1), WOOD_PLANK);
    plank.scale.set(width, plankThick, plankDepth * (0.9 + jitter(index, 2) * 0.2));
    plank.position.copy(middle).addScaledVector(side, (jitter(index, 3) - 0.5) * 0.08);
    plank.position.y -= plankThick / 2 + (jitter(index, 4) - 0.5) * 0.03;
    target.copy(ahead).addScaledVector(side, 0).sub(middle).add(plank.position);
    plank.lookAt(target);
    plank.rotateY((jitter(index, 5) - 0.5) * 0.14);
    plank.rotateZ((jitter(index, 6) - 0.5) * 0.07);
    plank.userData.passUnder = true; // the walk strip above is the ground
    bridge.add(plank);
    s += plankDepth + 0.07 + jitter(index, 7) * 0.06;
    index += 1;
  }

  // Ropes: a hand rope and a foot rope on each side, hangers between them.
  const ropeSteps = Math.max(6, Math.ceil(total / 0.4));
  for (const sideSign of [-1, 1]) {
    const offset = side.clone().multiplyScalar(sideSign * (BRIDGE_WIDTH / 2 + 0.02));
    const hand: Vector3[] = [];
    const foot: Vector3[] = [];
    for (let step = 0; step <= ropeSteps; step += 1) {
      const at = start + (step / ropeSteps) * total;
      const point = pathAt(at).add(offset);
      // The hand rope sags a little more between the ends than the walk.
      const t = (at - start) / total;
      hand.push(point.clone().setY(point.y + 0.85 - 0.12 * 4 * t * (1 - t)));
      foot.push(point.clone().setY(point.y - 0.12));
    }
    bridge.add(makeRope(hand, 0.03, kit), makeRope(foot, 0.025, kit));
    const hangers = Math.max(2, Math.round(total / 0.6));
    for (let step = 1; step < hangers; step += 1) {
      const at = Math.round((step / hangers) * ropeSteps);
      bridge.add(makeRope([foot[at], hand[at]], 0.012, kit));
    }
    // A post at each end, where the ropes are tied.
    for (const at of [0, ropeSteps]) {
      const post = paintedWithKit(new CylinderGeometry(0.06, 0.08, 1.2, 8), kit, WOOD_DARK);
      post.position.copy(foot[at]).setY(foot[at].y + 0.45);
      post.userData.passUnder = true;
      bridge.add(post);
    }
  }
  return shadowed(bridge);
}

/** Spinning stars (lamp tops, arch keystone), turned every frame. */
type Spinner = { object: THREE.Object3D; speed: number };

/**
 * A star lamp post: slim plum post with gold bands, a glowing gold star on
 * top inside a soft glow, and a warm light.
 */
function makeStarLamp(spinners: Spinner[], withLight: boolean): THREE.Group {
  const lamp = new Group();
  const base = new Mesh(new CylinderGeometry(0.2, 0.26, 0.14, 16), GOLD);
  base.position.y = 0.07;
  const post = new Mesh(new CylinderGeometry(0.05, 0.065, 1.7, 10), PLUM);
  post.position.y = 0.95;
  const band = new Mesh(new TorusGeometry(0.085, 0.025, 6, 16), GOLD);
  band.rotation.x = Math.PI / 2;
  band.position.y = 1.55;
  const cup = new Mesh(new CylinderGeometry(0.16, 0.06, 0.12, 12), GOLD);
  cup.position.y = 1.85;
  const star = new Mesh(makeStarGeometry(0.24, 0.1, 0.06), STAR_GLOW);
  star.position.y = 2.15;
  spinners.push({ object: star, speed: 0.6 + Math.random() * 0.4 });
  const glow = new Sprite(
    new SpriteMaterial({
      map: getGlowTexture(),
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      opacity: 0.85,
    }),
  );
  glow.scale.set(1.3, 1.3, 1);
  glow.position.y = 2.15;
  lamp.add(base, post, band, cup, star, glow);
  if (withLight) {
    const light = new PointLight("#ffdcae", 5, 6.5, 1.8);
    light.position.y = 2.1;
    lamp.add(light);
  }
  shadowed(lamp, false);
  return lamp;
}

/** A little cluster of glowing lavender crystals (decor on the island's edge). */
function makeCrystals(): THREE.Group {
  const group = new Group();
  const sizes: Array<[number, number, number, number]> = [
    [0, 0, 0.32, 0],
    [0.28, 0.1, 0.2, 0.5],
    [-0.22, 0.18, 0.18, -0.4],
  ];
  for (const [x, z, size, tilt] of sizes) {
    const crystal = new Mesh(new OctahedronGeometry(size, 0), CRYSTAL);
    crystal.scale.set(0.7, 1.9, 0.7);
    crystal.position.set(x, size * 1.6, z);
    crystal.rotation.z = tilt * 0.4;
    group.add(crystal);
  }
  return shadowed(group, false);
}

/** Dark starry clouds hanging under the work island, like the islands' own. */
function makeStarryClouds(bottomY: number, spread: number): THREE.Group {
  const group = new Group();
  const material = new MeshStandardMaterial({
    map: getStarryTexture(),
    emissiveMap: getStarryTexture(),
    emissive: "#ffffff",
    emissiveIntensity: 0.55,
    roughness: 0.9,
  });
  const puffs: Array<[number, number, number, number]> = [
    [0, 0, 0, 1.0],
    [0.55, 0.35, 0.2, 0.75],
    [-0.5, 0.3, -0.25, 0.7],
    [0.15, 0.45, -0.6, 0.6],
    [-0.2, 0.5, 0.6, 0.62],
    [0.05, -0.55, 0.05, 0.55],
  ];
  for (const [x, y, z, size] of puffs) {
    const puff = new Mesh(new SphereGeometry(spread * size, 20, 14), material);
    puff.position.set(x * spread, bottomY + y * spread, z * spread);
    puff.scale.set(1.15, 0.8, 1.05);
    group.add(puff);
  }
  return group;
}

/**
 * The work island: a copy of the cloud station's round hill (hill_2) with its
 * top cut flat at y = 0, scaled so the flat top is LOFT_DECK_RADIUS across.
 * Same material as the islands, so the same pastel gradient.
 */
function makeWorkIsland(hill: THREE.Mesh): { mesh: THREE.Mesh; bottomY: number; flatRadius: number } {
  hill.updateWorldMatrix(true, false);
  const geometry = (hill.geometry as THREE.BufferGeometry).clone();
  // Bake the hill's own transforms (inside the model), not the islands' placement.
  const local = new Matrix4();
  let node: THREE.Object3D | null = hill;
  const chain: THREE.Object3D[] = [];
  while (node && !node.userData.isIslandsRoot) {
    chain.push(node);
    node = node.parent;
  }
  for (const item of chain) {
    item.updateMatrix();
    local.premultiply(item.matrix);
  }
  geometry.applyMatrix4(local);
  geometry.computeBoundingBox();
  const box = geometry.boundingBox!;
  const height = box.max.y - box.min.y;
  const cut = box.max.y - height * 0.3;
  const center = box.getCenter(new Vector3());
  const positions = geometry.getAttribute("position");
  const sectors = new Array(16).fill(0);
  for (let index = 0; index < positions.count; index += 1) {
    if (positions.getY(index) >= cut) {
      positions.setY(index, cut);
      const dx = positions.getX(index) - center.x;
      const dz = positions.getZ(index) - center.z;
      const sector =
        Math.floor(((Math.atan2(dz, dx) + Math.PI) / (Math.PI * 2)) * 16) % 16;
      sectors[sector] = Math.max(sectors[sector], Math.hypot(dx, dz));
    }
  }
  positions.needsUpdate = true;
  geometry.translate(-center.x, -cut, -center.z);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const ring = Math.max(0.01, Math.min(...sectors));
  const scale = LOFT_DECK_RADIUS / ring;
  // Not as tall as a straight scale-up would make it.
  const scaleY = scale * 0.34;
  const mesh = new Mesh(geometry, hill.material);
  mesh.scale.set(scale, scaleY, scale);
  mesh.userData.walkable = true;
  mesh.receiveShadow = true;
  mesh.castShadow = true;
  const bottomY = geometry.boundingBox!.min.y * scaleY;
  const halfWidth =
    Math.max(
      geometry.boundingBox!.max.x - geometry.boundingBox!.min.x,
      geometry.boundingBox!.max.z - geometry.boundingBox!.min.z,
    ) / 2;
  return { mesh, bottomY, flatRadius: Math.min(LOFT_DECK_RADIUS, halfWidth * scale) };
}

type Landing = { x: number; z: number; y: number };

/**
 * The bridge landing on `island` for a bridge toward (towardX, towardZ): of all
 * the spots on its top that are flat, open (the island itself is the first
 * thing a ray from above hits, so not under a house) and have flat ground all
 * round them, the one nearest the other end. Works for terraces too.
 */
function findEdgeLanding(
  surfaces: THREE.Object3D[],
  towardX: number,
  towardZ: number,
  blockers: THREE.Object3D[],
): Landing | null {
  const box = new Box3();
  for (const surface of surfaces) box.expandByObject(surface);
  // Only what stands over this island can hide its top.
  const nearby = blockers.filter((object) => {
    const other = new Box3().setFromObject(object);
    return (
      other.max.x >= box.min.x && other.min.x <= box.max.x &&
      other.max.z >= box.min.z && other.min.z <= box.max.z
    );
  });
  const raycaster = new Raycaster();
  const down = new Vector3(0, -1, 0);
  const origin = new Vector3();
  const normal = new Vector3();
  const topAt = (x: number, z: number): number | null => {
    origin.set(x, box.max.y + 5, z);
    raycaster.set(origin, down);
    const hit = raycaster.intersectObjects(nearby, false)[0];
    if (!hit || !surfaces.includes(hit.object) || !hit.face) return null;
    normal.copy(hit.face.normal).transformDirection(hit.object.matrixWorld);
    return normal.y >= 0.8 ? hit.point.y : null;
  };
  const step = 0.3;
  const ring = 0.55;
  const samples: Array<{ x: number; z: number; distance: number }> = [];
  for (let x = box.min.x + step / 2; x < box.max.x; x += step) {
    for (let z = box.min.z + step / 2; z < box.max.z; z += step) {
      samples.push({ x, z, distance: Math.hypot(towardX - x, towardZ - z) });
    }
  }
  samples.sort((one, two) => one.distance - two.distance);
  // Nearest first: the first spot that is open and flat all round wins.
  for (const { x, z } of samples) {
    const y = topAt(x, z);
    if (y === null) continue;
    let flat = true;
    for (let k = 0; k < 8 && flat; k += 1) {
      const angle = (k / 8) * Math.PI * 2;
      const around = topAt(x + Math.cos(angle) * ring, z + Math.sin(angle) * ring);
      if (around === null || Math.abs(around - y) > 0.3) flat = false;
    }
    if (flat) return { x, z, y };
  }
  return null;
}
type IslandNode = { key: string; mesh: THREE.Mesh; surfaces: THREE.Object3D[]; box: THREE.Box3 };

/**
 * Up-facing open spots on a hill's top (sampled from above): where agents
 * could stand. Used to size the walkway round small hill tops.
 */
function sampleHillTop(hill: THREE.Mesh, allBlockers: THREE.Object3D[], step: number) {
  const box = new Box3().setFromObject(hill);
  const blockers = allBlockers.filter((object) => {
    const other = new Box3().setFromObject(object);
    return (
      other.max.x >= box.min.x && other.min.x <= box.max.x &&
      other.max.z >= box.min.z && other.min.z <= box.max.z
    );
  });
  const raycaster = new Raycaster();
  const down = new Vector3(0, -1, 0);
  const normal = new Vector3();
  const points: Array<{ x: number; z: number; y: number }> = [];
  for (let x = box.min.x + step / 2; x < box.max.x; x += step) {
    for (let z = box.min.z + step / 2; z < box.max.z; z += step) {
      raycaster.set(new Vector3(x, box.max.y + 5, z), down);
      const hit = raycaster.intersectObjects(blockers, false)[0];
      if (!hit || hit.object !== hill || !hit.face) continue;
      normal.copy(hit.face.normal).transformDirection(hill.matrixWorld);
      if (normal.y >= 0.7) points.push({ x, z, y: hit.point.y });
    }
  }
  return points;
}

const WALKWAY_SECTORS = 32;
const WALKWAY_WIDTH = 1.7;

/**
 * A wooden walkway round a small hill top (AO, 3 Dec 2026: every island must
 * be walkable). It hugs the edge of the hill's flat top, level with its
 * highest rim, on posts, with a rope rail outside. Its deck is roam ground.
 */
function makeHillWalkway(top: Array<{ x: number; z: number; y: number }>, kit: BridgeKit | null): {
  group: THREE.Group;
  deck: THREE.Mesh;
  /** Adds the posts and rope rail, open where bridges join (world x/z). */
  finishRail: (openings: Array<{ x: number; z: number }>) => void;
} | null {
  if (top.length < 3) return null;
  const cx = top.reduce((sum, p) => sum + p.x, 0) / top.length;
  const cz = top.reduce((sum, p) => sum + p.z, 0) / top.length;
  const radii = new Array(WALKWAY_SECTORS).fill(0);
  const rimHeights = new Array(WALKWAY_SECTORS).fill(-Infinity);
  for (const point of top) {
    const angle = Math.atan2(point.z - cz, point.x - cx);
    const sector = Math.floor(((angle + Math.PI) / (Math.PI * 2)) * WALKWAY_SECTORS) % WALKWAY_SECTORS;
    const distance = Math.hypot(point.x - cx, point.z - cz);
    if (distance > radii[sector]) {
      radii[sector] = distance;
      rimHeights[sector] = point.y;
    }
  }
  // Fill empty sectors from their neighbours, smooth, keep a little overlap.
  for (let pass = 0; pass < WALKWAY_SECTORS; pass += 1) {
    for (let index = 0; index < WALKWAY_SECTORS; index += 1) {
      if (radii[index] > 0) continue;
      const before = radii[(index + WALKWAY_SECTORS - 1) % WALKWAY_SECTORS];
      const after = radii[(index + 1) % WALKWAY_SECTORS];
      if (before > 0 || after > 0) radii[index] = Math.max(before, after);
    }
  }
  const smooth = radii.map((radius, index) => {
    const before = radii[(index + WALKWAY_SECTORS - 1) % WALKWAY_SECTORS];
    const after = radii[(index + 1) % WALKWAY_SECTORS];
    return Math.max(0.5, (before + radius * 2 + after) / 4 - 0.2);
  });
  const levels = rimHeights.filter((height) => Number.isFinite(height)).sort((a, b) => a - b);
  // Level with the upper rim, so the walkway is never buried in the hill.
  const level = levels[Math.floor(levels.length * 0.8)] + 0.04;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let index = 0; index <= WALKWAY_SECTORS; index += 1) {
    const sector = index % WALKWAY_SECTORS;
    const angle = -Math.PI + ((sector + 0.5) / WALKWAY_SECTORS) * Math.PI * 2;
    const inner = smooth[sector];
    const outer = inner + WALKWAY_WIDTH;
    positions.push(Math.cos(angle) * inner, 0, Math.sin(angle) * inner);
    positions.push(Math.cos(angle) * outer, 0, Math.sin(angle) * outer);
    const along = (index / WALKWAY_SECTORS) * 2 * Math.PI * (inner + WALKWAY_WIDTH / 2);
    uvs.push(along / 1.2, 0, along / 1.2, 1);
    if (index < WALKWAY_SECTORS) {
      const a = index * 2;
      indices.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  // The walk itself is invisible: the planks on it are the bridges' own
  // (AO, 3 Dec 2026: no brown wood, all like the new pink-purple bridges).
  const deck = new Mesh(geometry, new MeshBasicMaterial({ visible: false, side: DoubleSide }));
  deck.userData.roam = true;
  const group = new Group();
  group.position.set(cx, level, cz);
  group.add(deck);
  const innerAt = (angle: number) => {
    const f = ((angle + Math.PI) / (Math.PI * 2)) * WALKWAY_SECTORS - 0.5;
    const i0 = ((Math.floor(f) % WALKWAY_SECTORS) + WALKWAY_SECTORS) % WALKWAY_SECTORS;
    const i1 = (i0 + 1) % WALKWAY_SECTORS;
    const t = f - Math.floor(f);
    return smooth[i0] * (1 - t) + smooth[i1] * t;
  };
  const meanRadius = smooth.reduce((sum, radius) => sum + radius, 0) / smooth.length + WALKWAY_WIDTH / 2;
  const plankCount = Math.max(12, Math.floor((Math.PI * 2 * meanRadius) / 0.42));
  for (let index = 0; index < plankCount; index += 1) {
    const angle = -Math.PI + ((index + 0.5) / plankCount) * Math.PI * 2 + (jitter(index, 8) - 0.5) * 0.03;
    const middle = innerAt(angle) + WALKWAY_WIDTH / 2 + (jitter(index, 9) - 0.5) * 0.06;
    const plank = kit
      ? new Mesh(kit.plank, kit.plankMaterial)
      : new Mesh(new BoxGeometry(1, 1, 1), WOOD_PLANK);
    plank.scale.set(WALKWAY_WIDTH * (0.92 + jitter(index, 10) * 0.08), 0.1, 0.3 + jitter(index, 11) * 0.05);
    plank.position.set(Math.cos(angle) * middle, -0.05 - jitter(index, 12) * 0.02, Math.sin(angle) * middle);
    plank.rotation.set(0, -angle + (jitter(index, 13) - 0.5) * 0.1, (jitter(index, 14) - 0.5) * 0.05);
    plank.userData.passUnder = true;
    group.add(plank);
  }
  deck.userData.railed = true;
  // Posts along the outer edge, rope rail on top; gaps where bridges join.
  const finishRail = (openings: Array<{ x: number; z: number }>) => {
    const postGeometry = new CylinderGeometry(0.06, 0.07, 1.6, 8);
    const points = smooth.map((inner, sector) => {
      const angle = -Math.PI + ((sector + 0.5) / WALKWAY_SECTORS) * Math.PI * 2;
      const outer = inner + WALKWAY_WIDTH - 0.05;
      return new Vector3(Math.cos(angle) * outer, 0.6, Math.sin(angle) * outer);
    });
    const open = points.map((point) =>
      openings.some((gap) => Math.hypot(point.x + cx - gap.x, point.z + cz - gap.z) < 1.25),
    );
    points.forEach((point, sector) => {
      if (sector % 3 !== 0 || open[sector]) return;
      const post = paintedWithKit(postGeometry.clone(), kit, WOOD_DARK);
      post.position.set(point.x, -0.2, point.z);
      post.castShadow = true;
      group.add(post);
    });
    // Runs of closed sectors, each its own rope.
    const addRope = (run: Vector3[], closed: boolean) => {
      if (run.length < 2) return;
      group.add(makeRope(run, 0.025, kit, closed));
    };
    const firstOpen = open.indexOf(true);
    if (firstOpen === -1) {
      addRope(points, true);
      return;
    }
    let run: Vector3[] = [];
    for (let step = 1; step <= WALKWAY_SECTORS; step += 1) {
      const sector = (firstOpen + step) % WALKWAY_SECTORS;
      if (open[sector]) {
        addRope(run, false);
        run = [];
      } else {
        run.push(points[sector]);
      }
    }
    addRope(run, false);
  };
  return { group, deck, finishRail };
}

/** Is the straight line a-b (world x/z) clear of every island but its own two ends? */
function bridgeLineIsClear(a: Landing, b: Landing, skip: IslandNode[], all: IslandNode[]) {
  for (let step = 1; step < 10; step += 1) {
    const t = step / 10;
    const x = a.x + (b.x - a.x) * t;
    const z = a.z + (b.z - a.z) * t;
    for (const node of all) {
      if (skip.includes(node)) continue;
      const box = node.box;
      if (x > box.min.x + 0.3 && x < box.max.x - 0.3 && z > box.min.z + 0.3 && z < box.max.z - 0.3) {
        return false;
      }
    }
  }
  return true;
}

/** Debug info about the last built loft world: `window.__loftWorld`. */
const publishLoftWorld = (info: unknown) => {
  (globalThis as { __loftWorld?: unknown }).__loftWorld = info;
};

/**
 * Walkways round small hill tops, the bridges joining every island (a
 * shortest-bridges tree), the arch at the work island's bridge head, and the
 * lamps and crystals round its top. Adds them to root.
 */
function buildIslandLinks(
  root: THREE.Group,
  spinners: Spinner[],
  hillList: Array<[string, THREE.Mesh]>,
  work: { mesh: THREE.Mesh; flatRadius: number } | null,
) {
  const [deckX, deckZ] = LOFT_DECK_CENTER;
    // Every island as a node; bridges = shortest tree joining them all.
    // Everything solid a ray from above could hit (houses, windmill, the islands).
    const collectBlockers = () => {
      const list: THREE.Object3D[] = [];
      root.updateWorldMatrix(true, true);
      root.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (!mesh.isMesh || isSkyMesh(mesh) || isLooseMesh(mesh) || !isShown(mesh)) return;
        list.push(mesh);
      });
      return list;
    };
    const bridgeKit = findBridgeKit(root);
    // Small hill tops get a wooden walkway round them, so there is room to walk.
    const hillBlockers = collectBlockers();
    const walkwayInfo: Record<string, number> = {};
    const walkways: Array<NonNullable<ReturnType<typeof makeHillWalkway>>> = [];
    const bridgeEnds: Array<{ x: number; z: number }> = [];
    const nodes: IslandNode[] = hillList.map(([key, mesh]) => {
      const surfaces: THREE.Object3D[] = [mesh];
      const top = sampleHillTop(mesh, hillBlockers, 0.25);
      walkwayInfo[`hill_${key}`] = top.length;
      // Under ~6 m² of open flat top: too small to walk about on.
      if (top.length * 0.0625 < 6) {
        const walkway = makeHillWalkway(top, bridgeKit);
        if (walkway) {
          root.add(walkway.group);
          surfaces.push(walkway.deck);
          walkways.push(walkway);
        }
      }
      return { key: `hill_${key}`, mesh, surfaces, box: new Box3().setFromObject(mesh) };
    });
    if (work) {
      nodes.push({ key: "work", mesh: work.mesh, surfaces: [work.mesh], box: new Box3().setFromObject(work.mesh) });
    }
    const centreOf = (node: IslandNode) => node.box.getCenter(new Vector3());
    type Edge = { a: number; b: number; from: Landing; to: Landing; cost: number };
    const edges: Edge[] = [];
    const rejected: string[] = [];
    const blockers = collectBlockers();
    for (let i = 0; i < nodes.length; i += 1) {
      for (let j = i + 1; j < nodes.length; j += 1) {
        const cj = centreOf(nodes[j]);
        const roughFrom = findEdgeLanding(nodes[i].surfaces, cj.x, cj.z, blockers);
        const to = roughFrom ? findEdgeLanding(nodes[j].surfaces, roughFrom.x, roughFrom.z, blockers) : null;
        const from = to ? findEdgeLanding(nodes[i].surfaces, to.x, to.z, blockers) : null;
        const pair = `${nodes[i].key}-${nodes[j].key}`;
        if (!from || !to) {
          rejected.push(`${pair}: no landing`);
          continue;
        }
        const run = Math.hypot(to.x - from.x, to.z - from.z);
        const rise = Math.abs(to.y - from.y);
        // Too steep to walk (agents step at most ~0.75 per 0.45).
        if (rise > run * 1.2) {
          rejected.push(`${pair}: steep ${rise.toFixed(1)}/${run.toFixed(1)}`);
          continue;
        }
        if (!bridgeLineIsClear(from, to, [nodes[i], nodes[j]], nodes)) {
          rejected.push(`${pair}: crosses an island`);
          continue;
        }
        edges.push({ a: i, b: j, from, to, cost: run + rise * 2 });
      }
    }
    edges.sort((one, two) => one.cost - two.cost);
    const parent = nodes.map((_, index) => index);
    const findRoot = (index: number): number =>
      parent[index] === index ? index : (parent[index] = findRoot(parent[index]));
    const built: Array<{ from: string; to: string; length: number; rise: number }> = [];
    for (const edge of edges) {
      const ra = findRoot(edge.a);
      const rb = findRoot(edge.b);
      if (ra === rb) continue;
      parent[ra] = rb;
      const from = new Vector3(edge.from.x, edge.from.y, edge.from.z);
      const to = new Vector3(edge.to.x, edge.to.y, edge.to.z);
      root.add(makeBridge(from, to, bridgeKit));
      bridgeEnds.push({ x: edge.from.x, z: edge.from.z }, { x: edge.to.x, z: edge.to.z });
      built.push({
        from: nodes[edge.a].key,
        to: nodes[edge.b].key,
        length: Number(from.distanceTo(to).toFixed(2)),
        rise: Number(Math.abs(to.y - from.y).toFixed(2)),
      });
      // The arch stands at the work island's end of its bridge(s).
      const workIndex = nodes.findIndex((node) => node.key === "work");
      if (edge.a === workIndex || edge.b === workIndex) {
        const head = edge.a === workIndex ? edge.from : edge.to;
        // (No arch: AO, 3 Dec 2026 — it crowded the bridge head.)
        (root.userData.bridgeAngles ??= []).push(Math.atan2(head.z - deckZ, head.x - deckX));
      }
    }

    for (const walkway of walkways) walkway.finishRail(bridgeEnds);

    // Star lamps round the work island's top, crystals between them.
    const bridgeAngles: number[] = root.userData.bridgeAngles ?? [];
    const awayFromBridges = (angle: number) =>
      bridgeAngles.every((bridgeAngle) => {
        let delta = Math.abs(angle - bridgeAngle) % (Math.PI * 2);
        if (delta > Math.PI) delta = Math.PI * 2 - delta;
        return delta > 0.45;
      });
    let lights = 0;
    for (const angle of LOFT_LAMP_ANGLES) {
      if (!awayFromBridges(angle)) continue;
      const lamp = makeStarLamp(spinners, lights < 4);
      lights += 1;
      lamp.position.set(
        deckX + Math.cos(angle) * LOFT_LAMP_RING,
        0,
        deckZ + Math.sin(angle) * LOFT_LAMP_RING,
      );
      root.add(lamp);
    }
    for (let index = 0; index < LOFT_LAMP_ANGLES.length; index += 1) {
      const angle =
        (LOFT_LAMP_ANGLES[index] + LOFT_LAMP_ANGLES[(index + 1) % LOFT_LAMP_ANGLES.length] +
          (index === LOFT_LAMP_ANGLES.length - 1 ? Math.PI * 2 : 0)) / 2;
      if (index % 2 === 1 || !awayFromBridges(angle)) continue;
      const crystals = makeCrystals();
      crystals.position.set(
        deckX + Math.cos(angle) * (LOFT_LAMP_RING + 0.05),
        0,
        deckZ + Math.sin(angle) * (LOFT_LAMP_RING + 0.05),
      );
      crystals.rotation.y = angle;
      root.add(crystals);
    }

    publishLoftWorld({
      bridges: built,
      rejected,
      hillTopSamples: walkwayInfo,
      bridgeKit: Boolean(bridgeKit),
      nodes: nodes.map((node) => node.key),
      workFlatRadius: work?.flatRadius,
    });
}

/** Builds the links the first time only (effects can run twice). */
function buildIslandLinksOnce(...args: Parameters<typeof buildIslandLinks>) {
  const [root] = args;
  if (root.userData.linksBuilt) return;
  root.userData.linksBuilt = true;
  const started = performance.now();
  buildIslandLinks(...args);
  (globalThis as { __loftWorldMs?: number }).__loftWorldMs = Math.round(performance.now() - started);
}

const turnSpinners = (spinners: Spinner[], delta: number) => {
  for (const spinner of spinners) spinner.object.rotation.y += delta * spinner.speed;
};

/**
 * The cloud station's islands and fish (its own sky hidden), animated, with
 * the work island beside them. Bridges join every island into one walkable
 * whole (a shortest-bridges tree over the four hills and the work island);
 * the model's own narrow rope bridge is replaced by one of them. The islands
 * are moved so the hill nearest the work island is level with its top (y = 0).
 */
/** Debug breadcrumbs of the loft scene's loading: `window.__loftTrace`. */
const loftTrace = (step: string) => {
  const holder = globalThis as { __loftTrace?: string[] };
  (holder.__loftTrace ??= []).push(`${Math.round(performance.now())} ${step}`);
  if (holder.__loftTrace.length > 60) holder.__loftTrace.splice(0, 20);
};

/** The islands, fish and work island (no bridges yet), from the loaded model. */
function buildLoftWorld(scene: THREE.Object3D) {
    const root = new Group();
    const spinners: Spinner[] = [];
    const islands = cloneSkinned(scene);
    islands.userData.isIslandsRoot = true;
    islands.traverse((child) => {
      // The model's own rope bridge is too narrow to walk: a wider one replaces it.
      if (child.name === "bridge" && /hill_3/.test(child.parent?.name ?? "")) child.visible = false;
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      if (isSkyMesh(mesh)) mesh.visible = false;
      mesh.frustumCulled = false; // skinned fish swim out of their rest bounds
    });
    islands.updateWorldMatrix(true, true);
    const box = new Box3();
    islands.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || isSkyMesh(mesh) || isLooseMesh(mesh) || !isShown(mesh)) return;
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

    // The work island, its top at y = 0.
    const [deckX, deckZ] = LOFT_DECK_CENTER;
    const template = hills["2"] ?? Object.values(hills)[0];
    const work = template ? makeWorkIsland(template) : null;
    if (work) {
      work.mesh.position.set(deckX, 0, deckZ);
      root.add(work.mesh);
      const clouds = makeStarryClouds(work.bottomY * 0.82, LOFT_DECK_RADIUS * 0.32);
      clouds.position.set(deckX, 0, deckZ);
      root.add(clouds);
    }

    // Level the islands with the work island at the hill nearest to it.
    const hillList = Object.entries(hills).sort(([a], [b]) => a.localeCompare(b));
    const nearest = hillList
      .map(([, mesh]) => findHillLanding(mesh, deckX, deckZ))
      .filter((landing): landing is Landing => landing !== null)
      .sort(
        (one, two) =>
          Math.hypot(one.x - deckX, one.z - deckZ) - Math.hypot(two.x - deckX, two.z - deckZ),
      )[0];
    if (nearest) {
      islands.position.y -= nearest.y;
      root.updateWorldMatrix(true, true);
    }

    loftTrace("islands memo end");
    return { root, islands, spinners, hillList, work };
}

/**
 * The loft's sky, islands and work island. The two models are loaded here in
 * an effect and added by hand, not through Suspense: in a Suspense boundary
 * their first render was thrown away again and again and never shown (3 Dec
 * 2026). The heavy part (bridges, walkways, ground rays) runs once loaded.
 */
function LoftWorld() {
  const groupRef = useRef<THREE.Group>(null);
  const mixerRef = useRef<AnimationMixer | null>(null);
  const spinnersRef = useRef<Spinner[]>([]);
  useEffect(() => {
    let cancelled = false;
    const holder = groupRef.current;
    const added: THREE.Object3D[] = [];
    const loader = new GLTFLoader();
    loftTrace("world load start");
    Promise.all([loader.loadAsync(LOFT_SKY_URL), loader.loadAsync(LOFT_CLOUD_STATION_URL)])
      .then(([sky, station]) => {
        if (cancelled || !holder) return;
        loftTrace("world loaded");
        const skyObject = buildLoftSky(sky.scene);
        holder.add(skyObject);
        added.push(skyObject);
        const world = buildLoftWorld(station.scene);
        holder.add(world.root);
        added.push(world.root);
        holder.updateWorldMatrix(true, true);
        buildIslandLinksOnce(world.root, world.spinners, world.hillList, world.work);
        loftTrace("world links built");
        const { heights, kinds } = measureIslandGround(world.root);
        setLoftIslandGround(heights, kinds);
        loftTrace("world ground measured");
        const mixer = new AnimationMixer(world.islands);
        for (const clip of station.animations) mixer.clipAction(clip).play();
        mixerRef.current = mixer;
        spinnersRef.current = world.spinners;
      })
      .catch((error: unknown) => {
        loftTrace(`world FAILED: ${String((error as Error)?.stack ?? error).slice(0, 400)}`);
        console.error("[loft] could not build the islands", error);
      });
    return () => {
      cancelled = true;
      for (const object of added) holder?.remove(object);
      mixerRef.current?.stopAllAction();
      mixerRef.current = null;
      spinnersRef.current = [];
    };
  }, []);
  useFrame((_, delta) => {
    mixerRef.current?.update(delta);
    turnSpinners(spinnersRef.current, delta);
  });
  return <group ref={groupRef} />;
}

const DESK_WOOD = new MeshStandardMaterial({ color: "#4e3140", roughness: 0.55, metalness: 0.05 });
const DESK_LAVENDER = new MeshStandardMaterial({ color: "#b9a3e8", roughness: 0.5, metalness: 0.15 });
const CUSHION = new MeshStandardMaterial({ color: "#7a5aa6", roughness: 0.85 });
const HOLO = new MeshBasicMaterial({
  color: "#9fe3ff",
  transparent: true,
  opacity: 0.42,
  side: DoubleSide,
  depthWrite: false,
  blending: AdditiveBlending,
  toneMapped: false,
});
const HOLO_LINES = new MeshBasicMaterial({
  color: "#e6d4ff",
  transparent: true,
  opacity: 0.55,
  depthWrite: false,
  blending: AdditiveBlending,
  toneMapped: false,
});

/**
 * One celestial desk set, chair at the origin facing +z (south) to the desk:
 * plum-dark wood top with a gold edge, lavender legs, a floating holographic
 * screen on a gold stand, a little crystal, and a plum chair.
 */
function makeCelestialDesk(): THREE.Group {
  const group = new Group();
  const add = (mesh: THREE.Mesh, x: number, y: number, z: number) => {
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  const [x0, x1] = LOFT_DESK_SPAN.x;
  const [z0, z1] = LOFT_DESK_SPAN.z;
  const width = x1 - x0;
  const depth = z1 - z0;
  const cx = (x0 + x1) / 2;
  const cz = (z0 + z1) / 2;
  add(new Mesh(new BoxGeometry(width, 0.05, depth), DESK_WOOD), cx, 0.74, cz);
  // Gold edge round the top.
  add(new Mesh(new BoxGeometry(width + 0.03, 0.025, 0.025), GOLD), cx, 0.755, z0);
  add(new Mesh(new BoxGeometry(width + 0.03, 0.025, 0.025), GOLD), cx, 0.755, z1);
  add(new Mesh(new BoxGeometry(0.025, 0.025, depth), GOLD), x0, 0.755, cz);
  add(new Mesh(new BoxGeometry(0.025, 0.025, depth), GOLD), x1, 0.755, cz);
  const legGeometry = new CylinderGeometry(0.03, 0.03, 0.72, 8);
  for (const lx of [x0 + 0.08, x1 - 0.08]) {
    for (const lz of [z0 + 0.08, z1 - 0.08]) add(new Mesh(legGeometry, DESK_LAVENDER), lx, 0.36, lz);
  }
  // Holographic screen: gold stand, a floating pane and a few light lines.
  add(new Mesh(new CylinderGeometry(0.1, 0.12, 0.03, 16), GOLD), cx, 0.78, z1 - 0.2);
  add(new Mesh(new CylinderGeometry(0.015, 0.015, 0.2, 6), GOLD), cx, 0.88, z1 - 0.2);
  const pane = add(new Mesh(new PlaneGeometry(0.8, 0.44), HOLO), cx, 1.17, z1 - 0.2);
  pane.rotation.y = Math.PI; // faces the chair (north)
  pane.userData.holo = true;
  for (let line = 0; line < 3; line += 1) {
    const bar = add(
      new Mesh(new PlaneGeometry(0.5 - line * 0.12, 0.025), HOLO_LINES),
      cx - 0.08 + line * 0.06,
      1.27 - line * 0.09,
      z1 - 0.21,
    );
    bar.rotation.y = Math.PI;
  }
  const crystal = add(new Mesh(new OctahedronGeometry(0.07, 0), CRYSTAL), x1 - 0.15, 0.85, cz + 0.12);
  crystal.scale.set(0.8, 1.6, 0.8);
  // Chair: gold stem and foot, plum seat and back with a gold edge.
  add(new Mesh(new CylinderGeometry(0.24, 0.26, 0.03, 20), GOLD), 0, 0.015, 0);
  add(new Mesh(new CylinderGeometry(0.03, 0.03, 0.42, 10), GOLD), 0, 0.23, 0);
  add(new Mesh(new BoxGeometry(0.46, 0.08, 0.44), CUSHION), 0, 0.47, 0);
  add(new Mesh(new BoxGeometry(0.46, 0.5, 0.06), CUSHION), 0, 0.76, -0.22);
  add(new Mesh(new BoxGeometry(0.48, 0.03, 0.07), GOLD), 0, 1.02, -0.22);
  return shadowed(group);
}

/** One celestial desk per seat on the work island; the screens shimmer softly. */
function LoftDeckDesks() {
  const desks = useMemo(
    () =>
      LOFT_DESK_SEATS.map(([seatX, seatZ]) => {
        const desk = makeCelestialDesk();
        desk.position.set(seatX, 0, seatZ);
        return desk;
      }),
    [],
  );
  useFrame(({ clock }) => {
    HOLO.opacity = 0.36 + Math.sin(clock.elapsedTime * 2.1) * 0.06;
  });
  return (
    <>
      {desks.map((desk, index) => (
        <primitive key={index} object={desk} />
      ))}
    </>
  );
}

/** A soft fill over the work island so faces read at night without washing out by day. */
function LoftDeckLights() {
  const [deckX, deckZ] = LOFT_DECK_CENTER;
  return (
    <pointLight position={[deckX, 5, deckZ]} color="#fff0f6" intensity={9} distance={13} decay={1.6} />
  );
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
      <LoftWorld />
      <Suspense fallback={null}>
        <LoftDeckDesks />
      </Suspense>
      <LoftDeckLights />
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
