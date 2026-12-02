"use client";

import { IS_LOFT_STYLE, IS_PACK_STYLE } from "@/features/retro-office/core/officeStyle";
import { useGLTF } from "@react-three/drei";
import type { ThreeEvent } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { SCALE } from "@/features/retro-office/core/constants";
import {
  FURNITURE_ROTATION,
  getItemBaseSize,
  getItemRotationRadians,
  ITEM_FOOTPRINT,
  resolveItemTypeKey,
  toWorld,
} from "@/features/retro-office/core/geometry";
import { getBrushedMetalTextures } from "@/features/retro-office/core/proceduralTextures";
import type { FurnitureItem } from "@/features/retro-office/core/types";
import type { InteractiveFurnitureModelProps } from "@/features/retro-office/objects/types";

/**
 * Models from the "Office Pack" set. Each one is auto-fitted (uniform scale,
 * centred, resting on the floor) into the bounding box of the original model
 * it replaces, so placement, footprints and FURNITURE_SCALE keep working.
 * These keep their own colours (no FURNITURE_TINT).
 * target = [minX, minY, minZ, maxX, maxY, maxZ] of the replaced model.
 */
type PackFit = {
  file: string;
  /** Folder of the file; defaults to the Office Pack folder. */
  base?: string;
  target: [number, number, number, number, number, number];
  rotY?: number;
};

const PACK_BASE = "/office-assets/models/pack/";

const FURNITURE_PACK_MODELS: Record<string, PackFit> = {
  desk_cubicle: { file: "desk.glb", target: [-0.01, 0, -0.38, 0.72, 0.38, 0.01] },
  chair: { file: "office-chair.glb", target: [0, 0, -0.31, 0.33, 0.61, 0] },
  couch: { file: "couch-wide.glb", target: [0, 0, -0.41, 0.98, 0.46, 0] },
  couch_v: { file: "couch-small.glb", target: [0, 0, -0.41, 0.73, 0.4, 0] },
  plant: { file: "houseplant.glb", target: [-0.11, 0, -0.12, 0.11, 0.65, 0.12] },
  computer: {
    file: "monitor.glb",
    target: [0, 0, -0.1, 0.39, 0.29, 0],
    rotY: Math.PI / 2,
  },
  table_rect: { file: "table.glb", target: [0, 0, -0.45, 0.84, 0.33, 0] },
  lamp: { file: "light-floor.glb", target: [-0.02, 0, -0.15, 0.14, 0.86, 0.03] },
  printer: { file: "printer.glb", target: [0, 0, -0.24, 0.19, 0.18, 0] },
  // New decor types: target is the item footprint in world units
  // (footprint * SCALE) with a height cap; FURNITURE_SCALE is [1, 1, 1].
  rug_round: { file: "rug-round.glb", target: [0, 0, 0, 2.34, 1, 2.34] },
  fire_extinguisher: {
    file: "fire-extinguisher.glb",
    target: [0, 0, 0, 0.252, 0.5, 0.252],
  },
  cardboard_boxes: {
    file: "cardboard-boxes.glb",
    target: [0, 0, 0, 0.72, 0.6, 0.612],
  },
  coat_rack: { file: "coat-rack.glb", target: [0, 0, 0, 0.396, 1.3, 0.396] },
  file_cabinet: {
    file: "file-cabinet.glb",
    target: [0, 0, 0, 0.54, 0.95, 0.504],
  },
  vending: { file: "vending.glb", target: [0, 0, 0, 0.72, 1.5, 1.08] },
  water_cooler: { file: "water-cooler.glb", target: [0, 0, 0, 0.43, 1.1, 0.43] },
  // Wall-mounted (placed with elevation against a wall, front facing +Z).
  wall_art_a: {
    file: "wall-art-a.glb",
    target: [0, 0, 0, 0.54, 0.95, 0.072],
    rotY: Math.PI,
  },
  wall_art_b: {
    file: "wall-art-b.glb",
    target: [0, 0, 0, 0.54, 0.95, 0.072],
    rotY: Math.PI,
  },
  wall_art_c: {
    file: "wall-art-c.glb",
    target: [0, 0, 0, 0.54, 0.95, 0.072],
    rotY: Math.PI,
  },
  window_blinds: {
    file: "window-blinds.glb",
    target: [0, 0, 0, 1.62, 1.1, 0.108],
  },
};

const LOFT_BASE = "/office-assets/models/loft/";

/**
 * Loft style: gamer-room props (decimated in Blender, origin bottom-centre).
 * Same auto-fit as the Office Pack; new decor types use footprint * SCALE.
 */
const FURNITURE_LOFT_MODELS: Record<string, PackFit> = {
  chair: {
    file: "gaming-chair.glb",
    base: LOFT_BASE,
    target: [0, 0, -0.31, 0.33, 0.61, 0],
  },
  computer: {
    file: "monitor.glb",
    base: LOFT_BASE,
    target: [0, 0, -0.1, 0.39, 0.29, 0],
  },
  loft_robot: { file: "robot.glb", base: LOFT_BASE, target: [0, 0, 0, 0.432, 0.85, 0.54] },
  loft_cat_rug: { file: "cat-rug.glb", base: LOFT_BASE, target: [0, 0, 0, 1.08, 0.4, 1.08] },
  loft_knight: { file: "knight.glb", base: LOFT_BASE, target: [0, 0, 0, 0.468, 0.75, 0.36] },
  loft_ball: { file: "ball.glb", base: LOFT_BASE, target: [0, 0, 0, 0.252, 0.3, 0.252] },
  loft_rc_robot: { file: "rc-robot.glb", base: LOFT_BASE, target: [0, 0, 0, 0.288, 0.45, 0.504] },
  loft_gamepad: { file: "gamepad.glb", base: LOFT_BASE, target: [0, 0, 0, 0.288, 0.12, 0.288] },
  loft_pc_tower: { file: "pc-tower.glb", base: LOFT_BASE, target: [0, 0, 0, 0.468, 0.6, 0.54] },
  // Wall-mounted on the north wall; the shelf's front faces +X in the file.
  loft_hex_shelf: {
    file: "hex-shelf.glb",
    base: LOFT_BASE,
    target: [0, 0, 0, 1.08, 0.95, 0.108],
    rotY: -Math.PI / 2,
  },
};

/** GLB swaps for the current office style ("classic" uses none). */
export const FURNITURE_PACK: Record<string, PackFit> = IS_PACK_STYLE
  ? FURNITURE_PACK_MODELS
  : IS_LOFT_STYLE
    ? FURNITURE_LOFT_MODELS
    : {};


export const FURNITURE_GLB: Record<string, string> = {
  desk_cubicle: "/office-assets/models/furniture/desk.glb",
  executive_desk: "/office-assets/models/furniture/deskCorner.glb",
  chair: "/office-assets/models/furniture/chairDesk.glb",
  round_table: "/office-assets/models/furniture/tableRound.glb",
  couch: "/office-assets/models/furniture/loungeSofa.glb",
  couch_v: "/office-assets/models/furniture/loungeDesignChair.glb",
  bookshelf: "/office-assets/models/furniture/bookcaseClosed.glb",
  plant: "/office-assets/models/furniture/pottedPlant.glb",
  beanbag: "/office-assets/models/furniture/loungeDesignChair.glb",
  pingpong: "/office-assets/models/furniture/tableCoffee.glb",
  table_rect: "/office-assets/models/furniture/table.glb",
  coffee_machine: "/office-assets/models/furniture/kitchenCoffeeMachine.glb",
  fridge: "/office-assets/models/furniture/kitchenFridgeSmall.glb",
  water_cooler: "/office-assets/models/furniture/plantSmall1.glb",
  whiteboard: "/office-assets/models/furniture/bookcaseClosed.glb",
  kanban_board: "/office-assets/models/furniture/deskCorner.glb",
  cabinet: "/office-assets/models/furniture/kitchenCabinet.glb",
  computer: "/office-assets/models/furniture/computerScreen.glb",
  lamp: "/office-assets/models/furniture/lampRoundFloor.glb",
  printer: "/office-assets/models/furniture/kitchenCoffeeMachine.glb",
  ...Object.fromEntries(
    Object.entries(FURNITURE_PACK).map(([type, fit]) => [
      type,
      (fit.base ?? PACK_BASE) + fit.file,
    ]),
  ),
};

export const FURNITURE_SCALE: Record<string, [number, number, number]> = {
  desk_cubicle: [1.5, 1.5, 1.5],
  executive_desk: [1.8, 1.8, 1.8],
  chair: [1.2, 1.2, 1.2],
  round_table: [3.2, 3.2, 3.2],
  couch: [1.8, 1.8, 1.8],
  couch_v: [1.4, 1.4, 1.4],
  bookshelf: [1.5, 2, 1.5],
  plant: [1.2, 1.8, 1.2],
  beanbag: [1, 1, 1],
  pingpong: [2.4, 1.2, 1.6],
  table_rect: [1.4, 1.2, 1.0],
  coffee_machine: [0.8, 0.8, 0.8],
  fridge: [1, 1.4, 1],
  water_cooler: [1, 2, 1],
  whiteboard: [0.6, 1.4, 0.3],
  kanban_board: [1.8, 1.8, 1.8],
  cabinet: [2.6, 1.2, 1],
  computer: [1.1, 1.1, 1.1],
  lamp: [1.2, 1.2, 1.2],
  printer: [1, 1.2, 0.8],
};

export const FURNITURE_Y_OFFSET: Record<string, number> = {
  computer: 0.61,
};

/** Global offset for all kanban desk clutter (papers, monitor, mug, etc.). */
export const KANBAN_CLUTTER_OFFSET = { x: -1, y: 1, z: -2 };

export const FURNITURE_TINT: Record<string, string | null> = {
  desk_cubicle: "#8b5e32",
  executive_desk: "#6b3c1a",
  chair: "#4a5568",
  round_table: "#9a6332",
  couch: "#3d5575",
  couch_v: "#5a4870",
  bookshelf: "#5c3520",
  beanbag: null,
  computer: "#363c58",
  pingpong: "#2d6048",
  table_rect: "#7a5028",
  coffee_machine: "#2d2d38",
  fridge: "#505a60",
  water_cooler: "#3a5070",
  whiteboard: "#f4f2ee",
  kanban_board: "#8b5e32",
  cabinet: "#3c4248",
  plant: null,
  lamp: "#c8a060",
  printer: "#404858",
};

const furnitureTemplateCache = new Map<string, THREE.Object3D>();

type InstancedFurnitureMeshDef = {
  castShadow: boolean;
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  matrixWorld: THREE.Matrix4;
  receiveShadow: boolean;
};

const fitPackTemplate = (
  inner: THREE.Object3D,
  itemType: string,
  fit: PackFit,
): THREE.Object3D => {
  const scale = FURNITURE_SCALE[itemType] ?? [1, 1, 1];
  const holder = new THREE.Group();
  const rotator = new THREE.Group();
  rotator.rotation.y = fit.rotY ?? 0;
  rotator.add(inner);
  holder.add(rotator);
  holder.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(rotator);
  if (box.isEmpty()) return holder;
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const [x0, y0, z0, x1, y1, z1] = fit.target;
  // Uniform world-space fit; FURNITURE_SCALE is divided back out so the
  // final (scale * holder) transform does not stretch the model.
  const k = Math.min(
    ((x1 - x0) * scale[0]) / Math.max(size.x, 1e-6),
    ((y1 - y0) * scale[1]) / Math.max(size.y, 1e-6),
    ((z1 - z0) * scale[2]) / Math.max(size.z, 1e-6),
  );
  const sx = k / scale[0];
  const sy = k / scale[1];
  const sz = k / scale[2];
  holder.scale.set(sx, sy, sz);
  holder.position.set(
    (x0 + x1) / 2 - center.x * sx,
    y0 - box.min.y * sy,
    (z0 + z1) / 2 - center.z * sz,
  );
  holder.updateMatrixWorld(true);
  return holder;
};

const resolveFurnitureTemplate = (params: {
  glbPath: string;
  itemColor: string | undefined;
  itemType: string;
  scene: THREE.Object3D;
}) => {
  const cacheKey = `${params.glbPath}:${params.itemType}:${params.itemColor ?? ""}`;
  const cached = furnitureTemplateCache.get(cacheKey);
  if (cached) return cached;

  const packFit = FURNITURE_PACK[params.itemType];
  const rawTint = packFit
    ? null
    : params.itemType === "beanbag"
      ? (params.itemColor ?? null)
      : FURNITURE_TINT[params.itemType];
  const tintColor = rawTint ? new THREE.Color(rawTint) : null;
  const source = params.scene.clone(true);
  const template = packFit
    ? fitPackTemplate(source, params.itemType, packFit)
    : source;

  let meshIndex = 0;
  template.traverse((child) => {
    if (!(child as THREE.Mesh).isMesh) return;
    const mesh = child as THREE.Mesh;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const templateMats = mats.map((material, materialIndex) => {
      const nextMaterial = material.clone() as THREE.MeshStandardMaterial;
      if (tintColor && "color" in nextMaterial) {
        // Strong lerp toward the tint keeps the color rich instead of letting
        // the pale GLB base albedo wash it out.
        nextMaterial.color.lerp(tintColor, 0.92);
        // ACES filmic tone mapping renders midtones slightly darker, so
        // brighten the tint by roughly 10% to compensate.
        nextMaterial.color.multiplyScalar(1.1);
        nextMaterial.color.r = Math.min(1, nextMaterial.color.r);
        nextMaterial.color.g = Math.min(1, nextMaterial.color.g);
        nextMaterial.color.b = Math.min(1, nextMaterial.color.b);
      }
      if ("roughness" in nextMaterial) {
        // Deterministic per-mesh roughness variation so surfaces catch the
        // environment light differently instead of reading uniformly flat.
        nextMaterial.roughness = 0.5 + ((meshIndex + materialIndex) % 4) * 0.07;
      }
      if ("metalness" in nextMaterial) nextMaterial.metalness = 0.08;
      if ("envMapIntensity" in nextMaterial) {
        nextMaterial.envMapIntensity = 0.7;
      }
      nextMaterial.userData = {
        ...nextMaterial.userData,
        furnitureSharedMaterial: true,
      };
      return nextMaterial;
    });
    mesh.material = Array.isArray(mesh.material)
      ? templateMats
      : templateMats[0];
    meshIndex += 1;
  });

  furnitureTemplateCache.set(cacheKey, template);
  return template;
};

const buildFurnitureItemMatrix = (item: FurnitureItem, itemType: string) => {
  const [wx, , wz] = toWorld(item.x, item.y);
  const yOffset = (FURNITURE_Y_OFFSET[itemType] ?? 0) + (item.elevation ?? 0);
  const scale = FURNITURE_SCALE[itemType] ?? [1, 1, 1];
  const rotY = getItemRotationRadians(item);
  const { width, height } = getItemBaseSize(item);
  const pivotX = width * SCALE * 0.5;
  const pivotZ = height * SCALE * 0.5;

  const containerMatrix = new THREE.Matrix4().makeTranslation(wx, yOffset, wz);
  const pivotMatrix = new THREE.Matrix4().makeTranslation(pivotX, 0, pivotZ);
  const rotationMatrix = new THREE.Matrix4().makeRotationY(rotY);
  const unpivotMatrix = new THREE.Matrix4().makeTranslation(
    -pivotX,
    0,
    -pivotZ,
  );
  const scaleMatrix = new THREE.Matrix4().makeScale(
    scale[0],
    scale[1],
    scale[2],
  );

  return containerMatrix
    .multiply(pivotMatrix)
    .multiply(rotationMatrix)
    .multiply(unpivotMatrix)
    .multiply(scaleMatrix);
};

type ProceduralModelProps = {
  /** Local footprint extent along X in world units. */
  widthWorld: number;
  /** Local footprint extent along Z in world units. */
  depthWorld: number;
  highlightColor: string;
  highlightIntensity: number;
};

const WHITEBOARD_STROKES: Array<{
  color: string;
  length: number;
  y: number;
  z: number;
}> = [
  { color: "#c0392b", length: 0.26, y: 0.78, z: -0.22 },
  { color: "#c0392b", length: 0.18, y: 0.73, z: -0.24 },
  { color: "#2563a8", length: 0.34, y: 0.66, z: 0.1 },
  { color: "#2563a8", length: 0.22, y: 0.6, z: 0.14 },
  { color: "#2e8b57", length: 0.16, y: 0.52, z: -0.1 },
  { color: "#1a1a1a", length: 0.3, y: 0.46, z: 0.05 },
];

/**
 * Free-standing office whiteboard built to fit exactly inside the item
 * footprint: thin along local X, long along local Z (the base rotation in
 * FURNITURE_ROTATION turns it to face the room).
 */
function WhiteboardProceduralModel({
  widthWorld,
  depthWorld,
  highlightColor,
  highlightIntensity,
}: ProceduralModelProps) {
  const metal = useMemo(() => getBrushedMetalTextures(), []);
  const boardLength = depthWorld - 0.08;
  const boardThickness = Math.min(widthWorld * 0.28, 0.05);
  const boardHeight = 0.54;
  const boardCenterY = 0.64;
  const frameThickness = 0.026;
  const legZ = boardLength / 2 - 0.04;
  const strokeX = boardThickness / 2 + 0.003;
  const trayY = boardCenterY - boardHeight / 2 - 0.015;

  const frameMaterial = (
    <meshStandardMaterial
      color="#c9cdd3"
      map={metal.map}
      roughnessMap={metal.roughnessMap}
      metalness={0.85}
      roughness={0.32}
    />
  );

  return (
    <group>
      {/* Legs and feet. */}
      {[-legZ, legZ].map((z) => (
        <group key={`wb-leg-${z}`}>
          <mesh position={[0, 0.2, z]} castShadow receiveShadow>
            <boxGeometry args={[0.035, 0.4, 0.045]} />
            {frameMaterial}
          </mesh>
          <mesh position={[0, 0.015, z]} castShadow receiveShadow>
            <boxGeometry args={[Math.min(widthWorld * 0.85, 0.16), 0.03, 0.06]} />
            {frameMaterial}
          </mesh>
        </group>
      ))}
      {/* Glossy white board surface. */}
      <mesh position={[0, boardCenterY, 0]} castShadow receiveShadow>
        <boxGeometry args={[boardThickness, boardHeight, boardLength]} />
        <meshStandardMaterial
          color="#f8f8f5"
          roughness={0.15}
          metalness={0.02}
          emissive={highlightColor}
          emissiveIntensity={highlightIntensity}
        />
      </mesh>
      {/* Rounded aluminum frame. */}
      {[
        boardCenterY + boardHeight / 2 + frameThickness / 2,
        boardCenterY - boardHeight / 2 - frameThickness / 2,
      ].map((y) => (
        <mesh key={`wb-rail-${y}`} position={[0, y, 0]} castShadow receiveShadow>
          <boxGeometry
            args={[
              boardThickness + 0.012,
              frameThickness,
              boardLength + frameThickness * 2,
            ]}
          />
          {frameMaterial}
        </mesh>
      ))}
      {[-1, 1].map((side) => (
        <mesh
          key={`wb-frame-end-${side}`}
          position={[0, boardCenterY, side * (boardLength / 2 + frameThickness / 2)]}
          castShadow
          receiveShadow
        >
          <boxGeometry
            args={[boardThickness + 0.012, boardHeight, frameThickness]}
          />
          {frameMaterial}
        </mesh>
      ))}
      {/* Marker strokes flush on the board surface. */}
      {WHITEBOARD_STROKES.map((stroke, index) => (
        <mesh
          key={`wb-stroke-${index}`}
          position={[strokeX, stroke.y, stroke.z * (boardLength / 1.08)]}
        >
          <boxGeometry
            args={[0.004, 0.016, stroke.length * (boardLength / 1.08)]}
          />
          <meshStandardMaterial color={stroke.color} roughness={0.5} />
        </mesh>
      ))}
      {/* Marker tray with two markers. */}
      <mesh
        position={[boardThickness / 2 + 0.028, trayY, 0]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[0.055, 0.014, boardLength * 0.55]} />
        {frameMaterial}
      </mesh>
      <mesh
        position={[boardThickness / 2 + 0.03, trayY + 0.016, -0.08]}
        rotation={[Math.PI / 2, 0, 0]}
        castShadow
      >
        <cylinderGeometry args={[0.009, 0.009, 0.08, 10]} />
        <meshStandardMaterial color="#c0392b" roughness={0.42} />
      </mesh>
      <mesh
        position={[boardThickness / 2 + 0.03, trayY + 0.016, 0.05]}
        rotation={[Math.PI / 2, 0, 0]}
        castShadow
      >
        <cylinderGeometry args={[0.009, 0.009, 0.08, 10]} />
        <meshStandardMaterial color="#2563a8" roughness={0.42} />
      </mesh>
    </group>
  );
}

/**
 * Free-standing water cooler with a translucent blue bottle, sized to stay
 * inside the item footprint.
 */
function WaterCoolerProceduralModel({
  widthWorld,
  depthWorld,
  highlightColor,
  highlightIntensity,
}: ProceduralModelProps) {
  const metal = useMemo(() => getBrushedMetalTextures(), []);
  const bodyW = Math.min(widthWorld, depthWorld) * 0.78;
  const bodyD = bodyW;
  const bodyH = 0.56;
  const bottleRadius = bodyW * 0.36;

  return (
    <group>
      {/* Base plinth. */}
      <mesh position={[0, 0.025, 0]} castShadow receiveShadow>
        <boxGeometry args={[bodyW + 0.015, 0.05, bodyD + 0.015]} />
        <meshStandardMaterial color="#9aa0a6" roughness={0.55} metalness={0.3} />
      </mesh>
      {/* Main body. */}
      <mesh position={[0, 0.05 + bodyH / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[bodyW, bodyH, bodyD]} />
        <meshStandardMaterial
          color="#eceef0"
          roughness={0.38}
          metalness={0.06}
          emissive={highlightColor}
          emissiveIntensity={highlightIntensity}
        />
      </mesh>
      {/* Drip tray recess on the front face. */}
      <mesh position={[0, 0.36, bodyD / 2 + 0.006]} receiveShadow>
        <boxGeometry args={[bodyW * 0.72, 0.1, 0.012]} />
        <meshStandardMaterial
          color="#c6cacd"
          map={metal.map}
          roughnessMap={metal.roughnessMap}
          metalness={0.7}
          roughness={0.4}
        />
      </mesh>
      {/* Two taps with colored handles. */}
      {[
        { handle: "#2563a8", x: -bodyW * 0.2 },
        { handle: "#c0392b", x: bodyW * 0.2 },
      ].map((tap) => (
        <group key={`wc-tap-${tap.handle}`} position={[tap.x, 0.47, bodyD / 2]}>
          <mesh position={[0, 0, 0.02]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.011, 0.011, 0.045, 10]} />
            <meshStandardMaterial
              color="#d8dcde"
              map={metal.map}
              roughnessMap={metal.roughnessMap}
              metalness={0.8}
              roughness={0.3}
            />
          </mesh>
          <mesh position={[0, 0.022, 0.036]} castShadow>
            <boxGeometry args={[0.028, 0.022, 0.018]} />
            <meshStandardMaterial color={tap.handle} roughness={0.45} />
          </mesh>
        </group>
      ))}
      {/* Collar between body and bottle. */}
      <mesh position={[0, 0.05 + bodyH + 0.02, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[bottleRadius + 0.02, bodyW * 0.46, 0.05, 20]} />
        <meshStandardMaterial color="#dfe2e5" roughness={0.4} metalness={0.1} />
      </mesh>
      {/* Translucent blue bottle. */}
      <mesh position={[0, 0.05 + bodyH + 0.045 + 0.13, 0]} castShadow>
        <cylinderGeometry args={[bottleRadius, bottleRadius * 0.86, 0.26, 20]} />
        <meshPhysicalMaterial
          color="#4aa8e0"
          transparent
          opacity={0.35}
          roughness={0.1}
          metalness={0}
        />
      </mesh>
      <mesh position={[0, 0.05 + bodyH + 0.045 + 0.27, 0]} castShadow>
        <cylinderGeometry
          args={[bottleRadius * 0.4, bottleRadius * 0.8, 0.04, 16]}
        />
        <meshPhysicalMaterial
          color="#4aa8e0"
          transparent
          opacity={0.35}
          roughness={0.1}
          metalness={0}
        />
      </mesh>
      {/* Cup dispenser tube on the front-left corner. */}
      <mesh position={[-bodyW * 0.26, 0.38, bodyD / 2 + 0.045]} castShadow>
        <cylinderGeometry args={[0.026, 0.026, 0.32, 12]} />
        <meshStandardMaterial
          color="#f4f5f6"
          transparent
          opacity={0.85}
          roughness={0.25}
          metalness={0.05}
        />
      </mesh>
    </group>
  );
}

export function InstancedFurnitureItems({
  itemType,
  items,
  onItemClick,
}: {
  itemType: string;
  items: FurnitureItem[];
  onItemClick?: (itemUid: string) => void;
}) {
  const glbPath = FURNITURE_GLB[itemType] ?? FURNITURE_GLB.table_rect;
  const { scene } = useGLTF(glbPath);
  const template = useMemo(
    () =>
      resolveFurnitureTemplate({
        glbPath,
        itemColor: undefined,
        itemType,
        scene,
      }),
    [glbPath, itemType, scene],
  );
  const meshRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const meshDefs = useMemo<InstancedFurnitureMeshDef[]>(() => {
    template.updateMatrixWorld(true);
    const nextDefs: InstancedFurnitureMeshDef[] = [];
    template.traverse((child) => {
      if (!(child as THREE.Mesh).isMesh) return;
      const mesh = child as THREE.Mesh;
      nextDefs.push({
        castShadow: mesh.castShadow,
        geometry: mesh.geometry,
        material: mesh.material as THREE.Material,
        matrixWorld: mesh.matrixWorld.clone(),
        receiveShadow: mesh.receiveShadow,
      });
    });
    return nextDefs;
  }, [template]);
  const itemMatrices = useMemo(
    () => items.map((item) => buildFurnitureItemMatrix(item, itemType)),
    [itemType, items],
  );
  const itemUidByInstanceId = useMemo(
    () => items.map((item) => item._uid),
    [items],
  );

  const handleClick = useMemo(
    () =>
      onItemClick
        ? (event: ThreeEvent<MouseEvent>) => {
            event.stopPropagation();
            const instanceId = event.instanceId;
            if (typeof instanceId !== "number") return;
            const itemUid = itemUidByInstanceId[instanceId];
            if (!itemUid) return;
            onItemClick(itemUid);
          }
        : undefined,
    [itemUidByInstanceId, onItemClick],
  );

  useLayoutEffect(() => {
    meshDefs.forEach((def, meshIndex) => {
      const instancedMesh = meshRefs.current[meshIndex];
      if (!instancedMesh) return;
      const worldMatrix = new THREE.Matrix4();
      for (let itemIndex = 0; itemIndex < itemMatrices.length; itemIndex += 1) {
        worldMatrix.multiplyMatrices(itemMatrices[itemIndex], def.matrixWorld);
        instancedMesh.setMatrixAt(itemIndex, worldMatrix);
      }
      instancedMesh.instanceMatrix.needsUpdate = true;
      instancedMesh.computeBoundingSphere();
    });
  }, [itemMatrices, meshDefs]);

  if (items.length === 0) return null;

  return (
    <>
      {meshDefs.map((def, meshIndex) => (
        <instancedMesh
          key={`${itemType}-${meshIndex}`}
          ref={(node) => {
            meshRefs.current[meshIndex] = node;
          }}
          args={[def.geometry, def.material, items.length]}
          castShadow={def.castShadow}
          receiveShadow={def.receiveShadow}
          onClick={handleClick}
        />
      ))}
    </>
  );
}

export function FurnitureModel({
  item,
  isSelected,
  isHovered,
  editMode,
  kanbanTaskCount = 0,
  onPointerDown,
  onPointerOver,
  onPointerOut,
  onClick,
}: InteractiveFurnitureModelProps) {
  const itemType = resolveItemTypeKey(item);
  const glbPath = FURNITURE_GLB[itemType] ?? FURNITURE_GLB.table_rect;
  const { scene } = useGLTF(glbPath);
  const template = useMemo(
    () =>
      resolveFurnitureTemplate({
        glbPath,
        itemColor: item.color,
        itemType,
        scene,
      }),
    [glbPath, item.color, itemType, scene],
  );
  const cloned = useMemo(() => template.clone(true), [template]);
  const [wx, , wz] = toWorld(item.x, item.y);
  const yOffset = (FURNITURE_Y_OFFSET[itemType] ?? 0) + (item.elevation ?? 0);
  const scale = FURNITURE_SCALE[itemType] ?? [1, 1, 1];
  const rotY = getItemRotationRadians(item);
  const { width, height } = getItemBaseSize(item);
  const pivotX = width * SCALE * 0.5;
  const pivotZ = height * SCALE * 0.5;
  const highlightColor = isSelected
    ? "#fbbf24"
    : isHovered && editMode
      ? "#4a90d9"
      : "#000000";
  const highlightIntensity = isSelected
    ? 0.35
    : isHovered && editMode
      ? 0.25
      : 0;
  const kanbanDeskLoadout = useMemo(() => {
    const visibleTaskCount = Math.max(0, Math.min(kanbanTaskCount, 12));
    if (visibleTaskCount === 0) {
      return {
        papers: [] as Array<{
          x: number;
          y: number;
          z: number;
          w: number;
          h: number;
          r: number;
          color: string;
        }>,
        folders: [] as Array<{
          x: number;
          y: number;
          z: number;
          w: number;
          h: number;
          d: number;
          color: string;
          r: number;
        }>,
        stickyNotes: [] as Array<{
          x: number;
          y: number;
          z: number;
          color: string;
          r: number;
        }>,
        binders: [] as Array<{
          x: number;
          y: number;
          z: number;
          w: number;
          h: number;
          d: number;
          color: string;
          r: number;
        }>,
      };
    }

    const cx = KANBAN_CLUTTER_OFFSET.x;
    const cy = KANBAN_CLUTTER_OFFSET.y;
    const cz = KANBAN_CLUTTER_OFFSET.z;

    const papers = Array.from(
      { length: Math.min(visibleTaskCount + 2, 14) },
      (_, index) => {
        const row = index % 4;
        const stack = Math.floor(index / 4);
        return {
          x: cx + -0.22 + row * 0.16 + (stack % 2) * 0.03,
          z: cz + 0.06 - stack * 0.12 + (row % 2) * 0.02,
          y: cy + stack * 0.007 + index * 0.0015,
          w: 0.17 + (index % 3) * 0.02,
          h: 0.12 + ((index + 1) % 2) * 0.02,
          r: -0.2 + row * 0.08 + stack * 0.03,
          color: ["#fff7df", "#f6edd2", "#efe4c7", "#fffaf0"][index % 4]!,
        };
      },
    );

    const folders = [
      {
        x: cx + 0.28,
        y: cy + 0.013,
        z: cz + 0.0,
        w: 0.24,
        h: 0.17,
        d: 0.035,
        color: "#d6a447",
        r: 0.16,
      },
      ...(visibleTaskCount >= 5
        ? [
            {
              x: cx + 0.06,
              y: cy + 0.018,
              z: cz + 0.14,
              w: 0.22,
              h: 0.16,
              d: 0.04,
              color: "#9d5f3f",
              r: -0.08,
            },
          ]
        : []),
    ];

    const stickyNotes = Array.from(
      { length: Math.min(2 + Math.floor(visibleTaskCount / 3), 5) },
      (_, index) => ({
        x: cx + -0.1 + index * 0.08,
        y: cy + 0.012 + index * 0.002,
        z: cz + -0.14 - (index % 2) * 0.04,
        color: ["#f7db5e", "#ffb35c", "#97d7f6", "#c0e56e", "#ff8fa3"][
          index % 5
        ]!,
        r: -0.15 + index * 0.08,
      }),
    );

    const binders =
      visibleTaskCount >= 7
        ? [
            {
              x: cx + -0.24,
              y: cy + 0.04,
              z: cz + -0.06,
              w: 0.12,
              h: 0.12,
              d: 0.18,
              color: "#5d7bb0",
              r: -0.08,
            },
            {
              x: cx + -0.14,
              y: cy + 0.047,
              z: cz + -0.1,
              w: 0.12,
              h: 0.13,
              d: 0.19,
              color: "#6f8b3d",
              r: 0.03,
            },
          ]
        : [];

    return {
      papers,
      folders,
      stickyNotes,
      binders,
    };
  }, [kanbanTaskCount]);

  useEffect(() => {
    const highlightActive = isSelected || (isHovered && editMode);
    cloned.traverse((child) => {
      if (!(child as THREE.Mesh).isMesh) return;
      const mesh = child as THREE.Mesh;
      const mats = Array.isArray(mesh.material)
        ? mesh.material
        : [mesh.material];
      const nextMats = mats.map((material) => {
        if (!(material instanceof THREE.MeshStandardMaterial)) {
          return material;
        }
        const hasOwnMaterial = Boolean(
          material.userData?.furnitureInstanceMaterial,
        );
        let nextMaterial = material;
        if (highlightActive && !hasOwnMaterial) {
          nextMaterial = material.clone();
          nextMaterial.userData = {
            ...material.userData,
            furnitureInstanceMaterial: true,
          };
        }
        if (!("emissive" in nextMaterial)) {
          return nextMaterial;
        }
        if (isSelected) {
          nextMaterial.emissive.set("#fbbf24");
          nextMaterial.emissiveIntensity = 0.35;
        } else if (isHovered && editMode) {
          nextMaterial.emissive.set("#4a90d9");
          nextMaterial.emissiveIntensity = 0.25;
        } else {
          nextMaterial.emissive.set("#000000");
          nextMaterial.emissiveIntensity = 0;
        }
        return nextMaterial;
      });
      mesh.material = Array.isArray(mesh.material) ? nextMats : nextMats[0];
    });
  }, [cloned, editMode, isHovered, isSelected]);

  return (
    <group
      position={[wx, yOffset, wz]}
      onPointerDown={(event) => {
        event.stopPropagation();
        onPointerDown(item._uid);
      }}
      onPointerOver={(event) => {
        event.stopPropagation();
        onPointerOver(item._uid);
      }}
      onPointerOut={(event) => {
        event.stopPropagation();
        onPointerOut();
      }}
      onClick={(event) => {
        event.stopPropagation();
        onClick?.(item._uid);
      }}
    >
      <group position={[pivotX, 0, pivotZ]} rotation={[0, rotY, 0]}>
        {itemType === "whiteboard" ? (
          <WhiteboardProceduralModel
            widthWorld={width * SCALE}
            depthWorld={height * SCALE}
            highlightColor={highlightColor}
            highlightIntensity={highlightIntensity}
          />
        ) : itemType === "water_cooler" && !FURNITURE_PACK.water_cooler ? (
          <WaterCoolerProceduralModel
            widthWorld={width * SCALE}
            depthWorld={height * SCALE}
            highlightColor={highlightColor}
            highlightIntensity={highlightIntensity}
          />
        ) : (
          <group position={[-pivotX, 0, -pivotZ]} scale={scale}>
            <primitive object={cloned} />
          </group>
        )}
        {itemType === "kanban_board" ? (
          <>
            {kanbanTaskCount > 0 ? (
              <>
                {/* Monitor. */}
                <mesh
                  position={[
                    KANBAN_CLUTTER_OFFSET.x + 0.02,
                    KANBAN_CLUTTER_OFFSET.y + 0.1,
                    KANBAN_CLUTTER_OFFSET.z + -0.16,
                  ]}
                  rotation={[0, -0.28, 0]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[0.22, 0.16, 0.03]} />
                  <meshStandardMaterial
                    color="#30374a"
                    roughness={0.48}
                    metalness={0.18}
                  />
                </mesh>
                {/* Keyboard. */}
                <mesh
                  position={[
                    KANBAN_CLUTTER_OFFSET.x + 0.02,
                    KANBAN_CLUTTER_OFFSET.y + 0.01,
                    KANBAN_CLUTTER_OFFSET.z + -0.03,
                  ]}
                  rotation={[-Math.PI / 2, -0.1, 0]}
                  castShadow
                >
                  <boxGeometry args={[0.22, 0.018, 0.09]} />
                  <meshStandardMaterial
                    color="#d8dce4"
                    roughness={0.82}
                    metalness={0.08}
                  />
                </mesh>
                {/* Mug. */}
                <mesh
                  position={[
                    KANBAN_CLUTTER_OFFSET.x + 0.24,
                    KANBAN_CLUTTER_OFFSET.y + 0.03,
                    KANBAN_CLUTTER_OFFSET.z + -0.17,
                  ]}
                  rotation={[-Math.PI / 2, 0.14, 0]}
                  castShadow
                >
                  <cylinderGeometry args={[0.04, 0.04, 0.09, 18]} />
                  <meshStandardMaterial
                    color="#2d4f73"
                    roughness={0.68}
                    metalness={0.12}
                  />
                </mesh>
                {/* Book stack. */}
                <mesh
                  position={[
                    KANBAN_CLUTTER_OFFSET.x + 0.34,
                    KANBAN_CLUTTER_OFFSET.y + 0.04,
                    KANBAN_CLUTTER_OFFSET.z + -0.06,
                  ]}
                  rotation={[0, 0.2, 0]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[0.17, 0.05, 0.24]} />
                  <meshStandardMaterial
                    color="#bcc5d0"
                    roughness={0.78}
                    metalness={0.12}
                  />
                </mesh>
                <mesh
                  position={[
                    KANBAN_CLUTTER_OFFSET.x + 0.34,
                    KANBAN_CLUTTER_OFFSET.y + 0.07,
                    KANBAN_CLUTTER_OFFSET.z + -0.06,
                  ]}
                  rotation={[0, 0.2, 0]}
                  castShadow
                >
                  <boxGeometry args={[0.17, 0.012, 0.24]} />
                  <meshStandardMaterial
                    color="#eef2f4"
                    roughness={0.92}
                    metalness={0.03}
                  />
                </mesh>
                <mesh
                  position={[
                    KANBAN_CLUTTER_OFFSET.x + 0.34,
                    KANBAN_CLUTTER_OFFSET.y + 0.095,
                    KANBAN_CLUTTER_OFFSET.z + -0.06,
                  ]}
                  rotation={[0, 0.2, 0]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[0.17, 0.05, 0.24]} />
                  <meshStandardMaterial
                    color="#cbd3db"
                    roughness={0.8}
                    metalness={0.1}
                  />
                </mesh>
                <mesh
                  position={[
                    KANBAN_CLUTTER_OFFSET.x + 0.34,
                    KANBAN_CLUTTER_OFFSET.y + 0.125,
                    KANBAN_CLUTTER_OFFSET.z + -0.06,
                  ]}
                  rotation={[0, 0.2, 0]}
                  castShadow
                >
                  <boxGeometry args={[0.17, 0.012, 0.24]} />
                  <meshStandardMaterial
                    color="#fffdf7"
                    roughness={0.94}
                    metalness={0.02}
                  />
                </mesh>
              </>
            ) : null}
            {kanbanDeskLoadout.papers.map((paper, index) => (
              <mesh
                key={`kanban-paper-${index}`}
                position={[paper.x, paper.y, paper.z]}
                rotation={[-Math.PI / 2, paper.r, 0]}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[paper.w, 0.018, paper.h]} />
                <meshStandardMaterial
                  color={paper.color}
                  roughness={0.94}
                  metalness={0.02}
                />
              </mesh>
            ))}
            {kanbanDeskLoadout.folders.map((folder, index) => (
              <mesh
                key={`kanban-folder-${index}`}
                position={[folder.x, folder.y, folder.z]}
                rotation={[-Math.PI / 2, folder.r, 0]}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[folder.w, folder.d, folder.h]} />
                <meshStandardMaterial
                  color={folder.color}
                  roughness={0.84}
                  metalness={0.06}
                />
              </mesh>
            ))}
            {kanbanDeskLoadout.stickyNotes.map((note, index) => (
              <mesh
                key={`kanban-sticky-${index}`}
                position={[note.x, note.y, note.z]}
                rotation={[-Math.PI / 2, note.r, 0]}
                castShadow
              >
                <boxGeometry args={[0.075, 0.014, 0.075]} />
                <meshStandardMaterial
                  color={note.color}
                  roughness={0.95}
                  metalness={0.01}
                />
              </mesh>
            ))}
            {kanbanDeskLoadout.binders.map((binder, index) => (
              <mesh
                key={`kanban-binder-${index}`}
                position={[binder.x, binder.y, binder.z]}
                rotation={[0, binder.r, 0]}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[binder.w, binder.h, binder.d]} />
                <meshStandardMaterial
                  color={binder.color}
                  roughness={0.74}
                  metalness={0.08}
                />
              </mesh>
            ))}
          </>
        ) : null}
      </group>
    </group>
  );
}

export function PlacementGhost({
  itemType,
  position,
}: {
  itemType: string;
  position: [number, number, number];
}) {
  const glbPath = FURNITURE_GLB[itemType] ?? FURNITURE_GLB.table_rect;
  const { scene } = useGLTF(glbPath);
  const template = useMemo(
    () =>
      resolveFurnitureTemplate({
        glbPath,
        itemColor: undefined,
        itemType,
        scene,
      }),
    [glbPath, itemType, scene],
  );
  const cloned = useMemo(() => template.clone(true), [template]);
  const scale = FURNITURE_SCALE[itemType] ?? [1, 1, 1];
  const rotY = FURNITURE_ROTATION[itemType] ?? 0;
  const footprint = ITEM_FOOTPRINT[itemType] ?? [40, 40];

  return (
    <group position={position} rotation={[0, rotY, 0]}>
      {itemType === "whiteboard" ? (
        <WhiteboardProceduralModel
          widthWorld={footprint[0] * SCALE}
          depthWorld={footprint[1] * SCALE}
          highlightColor="#000000"
          highlightIntensity={0}
        />
      ) : itemType === "water_cooler" && !FURNITURE_PACK.water_cooler ? (
        <WaterCoolerProceduralModel
          widthWorld={footprint[0] * SCALE}
          depthWorld={footprint[1] * SCALE}
          highlightColor="#000000"
          highlightIntensity={0}
        />
      ) : (
        <group scale={scale}>
          <primitive object={cloned} />
        </group>
      )}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.01, 0]}
        scale={
          itemType === "whiteboard" || itemType === "water_cooler"
            ? [1, 1, 1]
            : [scale[0], scale[2], 1]
        }
      >
        <planeGeometry args={[0.8, 0.8]} />
        <meshBasicMaterial color="#fbbf24" transparent opacity={0.25} />
      </mesh>
    </group>
  );
}

[...new Set(Object.values(FURNITURE_GLB))].forEach((path) =>
  useGLTF.preload(path),
);
