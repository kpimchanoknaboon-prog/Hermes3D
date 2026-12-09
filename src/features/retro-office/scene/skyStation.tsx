"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { Suspense, useEffect, useRef } from "react";
import { Environment } from "@react-three/drei";
import { OFFICE_ENVIRONMENT_HDR } from "@/features/retro-office/systems/atmosphere";
import type * as THREE from "three";
import {
  AnimationMixer,
  SRGBColorSpace,
  TextureLoader,
  type MeshBasicMaterial,
  type PointLight,
} from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { setLoftIslandGround, setLoftIslandSafety } from "@/features/retro-office/core/loftIsland";
import { SKY_BLOCKED_CELLS, SKY_PLACES } from "@/features/retro-office/core/skyPlaces";
import { isSkeldMeetingOn } from "@/features/retro-office/objects/skeldAgentFx";
import { SkeldStars } from "@/features/retro-office/objects/skeldStars";
import {
  SKY_DRACO_PATH,
  SKY_STATION_GROUND_URL,
  SKY_STATION_URL,
} from "@/features/retro-office/core/skyStation";
import { withAssetVersion } from "../core/assetVersion";
import { SKELD_CLEAR_URL } from "@/features/retro-office/core/skeld";
import { setSkeldFineClearance } from "@/features/retro-office/core/skeldClearance";

/**
 * Sky Station style: the whole scene is one Blender model (sky-station.glb,
 * Draco + WebP) placed at the origin as it is, in front of the cloud
 * station's sky. The walkable ground comes ready-made from
 * sky-station-ground.json: no raycasting here, ever. Nothing in this file is
 * shared with the Loft scene.
 */

/** o, c: per cell, the point farthest from walls (world dx, dz) and its clearance (cm). */
type GroundFile = {
  cols: number;
  rows: number;
  h: Array<number | null>;
  k: number[];
  o?: number[];
  c?: number[];
};

function prepareStation(scene: THREE.Object3D) {
  scene.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    // Draw only what the camera sees. Skinned meshes move out of their rest
    // bounds, so only they skip the check (the whole map used to skip it and
    // all 121 parts were drawn every frame, 9 Dec 2026).
    mesh.frustumCulled = !(mesh as THREE.SkinnedMesh).isSkinnedMesh;
    // Only the desks catch the light; everything else is painted (unlit).
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    {
      // Original colours, as the author made them (AO, 3 Dec 2026): no colour
      // overrides. Only the extra sides from blender/skeld.blend are hidden,
      // since the map already has its own hull sides.
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (material?.name === "au_hull_side") mesh.visible = false;
      // The lamps glow like the reference (Sketchfab's bloom): the model's
      // own emissive colours, brighter, so only they pass the bloom threshold.
      if (material?.emissive && material.emissive.getHex() !== 0) material.emissiveIntensity = 2;
      // Matte like the reference: no hard white glints from the top light
      // (the tables and floors were shining; measured, 3 Dec 2026).
      // Floors keep the model's own sheen, untouched (AO, 4 Dec 2026: shine
      // like the original; 0.45 was still too matte).
      if (material && "roughness" in material && !material.name?.startsWith("piso")) {
        material.roughness = Math.max(material.roughness, 0.75);
      }
      // Storage's floor is metal; with no Sketchfab reflections it came out
      // dark (50,62,67 vs 71,84,86 measured), so it takes more of the top light.
      if (material?.name === "piso_alm") material.metalness = 0.35;
    }
  });
}

/** Frees the GPU copies of a loaded model: geometry, materials and textures. */
function disposeObject(root: THREE.Object3D) {
  root.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry?.dispose();
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    for (const material of materials) {
      if (!material) continue;
      for (const value of Object.values(material)) {
        if (value && (value as THREE.Texture).isTexture) (value as THREE.Texture).dispose();
      }
      material.dispose();
    }
  });
}

let draco: DRACOLoader | null = null;
const getLoader = () => {
  const loader = new GLTFLoader();
  if (!draco) {
    draco = new DRACOLoader();
    draco.setDecoderPath(SKY_DRACO_PATH);
  }
  loader.setDRACOLoader(draco);
  return loader;
};

/** Debug breadcrumbs of the scene's loading: `window.__skyTrace`. */
const skyTrace = (step: string) => {
  const holder = globalThis as { __skyTrace?: string[] };
  (holder.__skyTrace ??= []).push(`${Math.round(performance.now())}ms ${step}`);
};

function SkyStationWorld() {
  const groupRef = useRef<THREE.Group>(null);
  const mixerRef = useRef<AnimationMixer | null>(null);
  useEffect(() => {
    let cancelled = false;
    const holder = groupRef.current;
    const added: THREE.Object3D[] = [];
    const loader = getLoader();
    skyTrace("load start");
    Promise.all([
      loader.loadAsync(SKY_STATION_URL),
      fetch(SKY_STATION_GROUND_URL).then((response) => {
        if (!response.ok) throw new Error(`ground ${response.status}`);
        return response.json() as Promise<GroundFile>;
      }),
    ])
      .then(([station, ground]) => {
        if (cancelled || !holder) return;
        prepareStation(station.scene);
        holder.add(station.scene);
        added.push(station.scene);
        const heights = new Float32Array(ground.h.length);
        ground.h.forEach((value, index) => {
          heights[index] = value === null ? Number.NaN : value;
        });
        setLoftIslandGround(heights, Uint8Array.from(ground.k), SKY_BLOCKED_CELLS);
        if (ground.o && ground.c) setLoftIslandSafety(ground.o, ground.c);
        // Optional: without it paths fall back to the nav cells.
        fetch(SKELD_CLEAR_URL)
          .then((response) => (response.ok ? response.json() : null))
          .then((file) => {
            if (cancelled || !file) return;
            setSkeldFineClearance(file);
            // Re-run the nav grid so new paths use it.
            setLoftIslandSafety(ground.o ?? [], ground.c ?? []);
          })
          .catch(() => undefined);
        const mixer = new AnimationMixer(station.scene);
        for (const clip of station.animations) mixer.clipAction(clip).play();
        mixerRef.current = mixer;
        skyTrace("ready");
      })
      .catch((error: unknown) => {
        skyTrace(`FAILED: ${String((error as Error)?.stack ?? error).slice(0, 400)}`);
        console.error("[sky] could not load the sky station", error);
      });
    return () => {
      cancelled = true;
      for (const object of added) {
        holder?.remove(object);
        disposeObject(object);
      }
      mixerRef.current?.stopAllAction();
      mixerRef.current = null;
    };
  }, []);
  useFrame((_, delta) => {
    mixerRef.current?.update(delta);
  });
  return <group ref={groupRef} />;
}

/**
 * The Skeld's space: a fixed picture behind everything, like the Sketchfab
 * viewer the reference comes from (black, violet dust on the right). Made by
 * blender/skeld_space.py.
 */
const SKELD_SPACE_URL = withAssetVersion("/models/skeld-space.jpg");

function SkeldSpace() {
  const scene = useThree((state) => state.scene);
  useEffect(() => {
    let disposed = false;
    const previous = scene.background;
    const texture = new TextureLoader().load(SKELD_SPACE_URL, () => {
      if (!disposed) scene.background = texture;
    });
    texture.colorSpace = SRGBColorSpace;
    return () => {
      disposed = true;
      scene.background = previous;
      texture.dispose();
    };
  }, [scene]);
  return null;
}

/** Room lights of the Skeld: light comes from the equipment, not the sky. */
const SKELD_ROOM_LIGHTS: Array<{ at: [number, number, number]; color: string; intensity: number; distance: number }> = [
  { at: [-14.2, 1.1, -0.5], color: "#38e8ff", intensity: 9, distance: 6 }, // Reactor core
  { at: [-11.3, 1.0, -4.6], color: "#ff9a40", intensity: 5, distance: 4.5 }, // Upper engine
  { at: [-11.3, 1.0, 5.6], color: "#ff9a40", intensity: 5, distance: 4.5 }, // Lower engine
  { at: [4.3, 1.0, 1.0], color: "#ff6fb8", intensity: 5, distance: 4.5 }, // Admin table
  { at: [4.6, 1.0, -0.2], color: "#5dff9a", intensity: 4, distance: 3.5 }, // Admin screens
  { at: [-4.4, 1.0, 1.4], color: "#ffd75a", intensity: 4, distance: 4 }, // Electrical
  { at: [-3.6, 1.0, -0.6], color: "#6ff0d0", intensity: 4, distance: 4 }, // MedBay scanner
  { at: [13.2, 1.0, -0.7], color: "#7aa8ff", intensity: 5, distance: 4.5 }, // Navigation
  { at: [4.05, 1.0, 7.0], color: "#7dffb0", intensity: 4, distance: 4 }, // Comms
];

/** The emergency table: a soft warm light, and a red siren while a meeting is on. */
function SkeldSiren() {
  const [x, z] = SKY_PLACES.find((place) => place.id === "standup")!.at;
  const light = useRef<PointLight>(null);
  const dome = useRef<MeshBasicMaterial>(null);
  const level = useRef(0);
  useFrame(({ clock }, delta) => {
    const on = isSkeldMeetingOn();
    level.current += ((on ? 1 : 0) - level.current) * Math.min(1, delta * 4);
    const blink = 0.5 + 0.5 * Math.sin(clock.elapsedTime * 6);
    if (light.current) light.current.intensity = level.current * (2 + blink * 8);
    if (dome.current) dome.current.opacity = 0.25 + level.current * blink * 0.75;
  });
  return (
    <group position={[x, 0, z]}>
      <pointLight position={[0, 1.6, 0]} color="#ffe2b0" intensity={1.6} distance={3.2} decay={1.8} />
      <pointLight ref={light} position={[0, 0.7, 0]} color="#ff2a2a" intensity={0} distance={6} decay={1.4} />
      <mesh position={[0, 0.42, 0]}>
        <sphereGeometry args={[0.09, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <meshBasicMaterial ref={dome} color="#ff3030" transparent opacity={0.25} toneMapped={false} />
      </mesh>
    </group>
  );
}

/**
 * The Skeld (AO, 3 Dec 2026): black space with a faint nebula, dim even
 * light and coloured light from each room's equipment, like the game.
 * Colours are the model's own; tone mapping is Neutral (RetroOffice3D) so
 * they come out as in the reference.
 */
function SkeldLights({ lite }: { lite: boolean }) {
  const { scene, gl, camera } = useThree();
  // The hull (0080_Dar) takes no image light, so its sides stay dark like the
  // reference; a material with its own envMap uses its own intensity.
  const hullDone = useRef<unknown>(null);
  const hullTriedAt = useRef(-Infinity);
  useFrame(() => {
    // The map and the image light load separately: retry until both are in.
    const environment = scene.environment;
    if (!environment || hullDone.current === environment) return;
    // At most one pass a second until the hull turns up: this used to walk
    // the whole scene every frame (9 Dec 2026).
    const now = performance.now();
    if (now - hullTriedAt.current < 1000) return;
    hullTriedAt.current = now;
    scene.traverse((child) => {
      const mesh = child as THREE.Mesh;
      const material = mesh.isMesh ? (mesh.material as THREE.MeshStandardMaterial) : null;
      if (material?.name === "0080_Dar") {
        material.envMap = environment;
        material.envMapIntensity = 0;
        material.needsUpdate = true;
        hullDone.current = environment;
      }
    });
  });
  useEffect(() => {
    // Debug handle for tuning the look against the reference: window.__skeldR3f.
    (globalThis as { __skeldR3f?: unknown }).__skeldR3f = { scene, gl, camera };
  }, [scene, gl, camera]);
  return (
    <group>
      <SkeldSpace />
      <SkeldStars />
      {/* Matched to the reference by measuring: light mostly from straight
          above, so floors are lit and the hull sides stay dark. */}
      <ambientLight color="#fff2e6" intensity={0.15} />
      {/* Light from below only: the hull sides come out dark brown like the
          reference (measured 20-25,11-15 vs 23,16), floors are not touched. */}
      <hemisphereLight args={["#000000", "#ffdcd6", 2]} />
      <directionalLight position={[0.5, 20, 0.5]} color="#ffffff" intensity={3.6} />
      {/* Neutral image light, like the Sketchfab viewer the reference comes from. */}
      <Suspense fallback={null}>
        <Environment files={OFFICE_ENVIRONMENT_HDR} environmentIntensity={0.12} />
      </Suspense>
      {/* Low: no room lights. Every point light costs every pixel of every
          lit material; the lamps' own glow still shows (9 Dec 2026). */}
      {lite ? null : SKELD_ROOM_LIGHTS.map((room, index) => (
        <pointLight key={index} position={room.at} color={room.color} intensity={room.intensity * 0.25} distance={room.distance} decay={1.5} />
      ))}
      <SkeldSiren />
    </group>
  );
}

/** Everything the Sky Station style draws in place of the office. */
export function SkyStationBackdrop({ lite = false }: { lite?: boolean }) {
  return (
    <group>
      <SkyStationWorld />
      <SkeldLights lite={lite} />
    </group>
  );
}
