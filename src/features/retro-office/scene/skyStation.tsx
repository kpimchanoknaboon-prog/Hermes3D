"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import type * as THREE from "three";
import {
  AdditiveBlending,
  AnimationMixer,
  BackSide,
  CanvasTexture,
  SRGBColorSpace,
  type MeshBasicMaterial,
  type PointLight,
} from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { setLoftIslandGround } from "@/features/retro-office/core/loftIsland";
import { IS_SKELD_STYLE } from "@/features/retro-office/core/officeStyle";
import { SKY_BLOCKED_CELLS, SKY_PLACES } from "@/features/retro-office/core/skyPlaces";
import { isSkeldMeetingOn } from "@/features/retro-office/objects/skeldAgentFx";
import {
  SKY_BACKDROP_URL,
  SKY_DRACO_PATH,
  SKY_MAIN_ISLAND_CENTER,
  SKY_STATION_GROUND_URL,
  SKY_STATION_URL,
  SKY_WORK_ISLAND_CENTER,
} from "@/features/retro-office/core/skyStation";

/**
 * Sky Station style: the whole scene is one Blender model (sky-station.glb,
 * Draco + WebP) placed at the origin as it is, in front of the cloud
 * station's sky. The walkable ground comes ready-made from
 * sky-station-ground.json: no raycasting here, ever. Nothing in this file is
 * shared with the Loft scene.
 */

type GroundFile = { cols: number; rows: number; h: Array<number | null>; k: number[] };

// The cloud station's sky sphere: radius ~6.3, centred at (0.08, 0.12, -1.5) in its model.
const BACKDROP_SCALE = 30;
const BACKDROP_CENTER: [number, number, number] = [0.08, 0.12, -1.5];

function placeBackdrop(scene: THREE.Object3D): THREE.Object3D {
  scene.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    const material = (mesh.material as THREE.Material).clone();
    material.depthWrite = false;
    (material as THREE.Material & { fog?: boolean }).fog = false;
    mesh.material = material;
    mesh.renderOrder = -9;
    mesh.frustumCulled = false;
  });
  scene.position.set(
    -BACKDROP_CENTER[0] * BACKDROP_SCALE,
    -BACKDROP_CENTER[1] * BACKDROP_SCALE,
    -BACKDROP_CENTER[2] * BACKDROP_SCALE,
  );
  scene.scale.setScalar(BACKDROP_SCALE);
  return scene;
}

function prepareStation(scene: THREE.Object3D) {
  scene.traverse((child) => {
    const mesh = child as THREE.Mesh;
    if (!mesh.isMesh) return;
    // Skinned fish swim out of their rest bounds.
    mesh.frustumCulled = false;
    // Only the desks catch the light; everything else is painted (unlit).
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    if (IS_SKELD_STYLE) {
      // Sketchfab's metal settings look black without an environment map.
      const material = mesh.material as THREE.MeshStandardMaterial;
      if (material && "metalness" in material) {
        material.metalness = 0;
        material.roughness = Math.max(material.roughness, 0.6);
        // Darker floors like the game: Cafeteria warm slate, the rest cool grey.
        // The ship's sides (added in Blender) a little lighter than space.
        // Medium grey so the hull reads against space (AO, 3 Dec 2026).
        if (material.name === "au_hull_side") material.color.set("#525B66");
        if (material.name === "0080_Dar") material.color.set("#4A525D");
        if (material.name.startsWith("piso")) {
          // Matte, so the room lights don't leave white hot spots.
          material.roughness = 0.92;
          material.color.setRGB(
            ...((material.name.startsWith("piso_caf") ? [0.42, 0.38, 0.34] : [0.55, 0.56, 0.6]) as [number, number, number]),
          );
        }
      }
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
      // The Skeld has no cloud sky: space is drawn instead (SkeldLights).
      IS_SKELD_STYLE ? Promise.resolve(null) : loader.loadAsync(SKY_BACKDROP_URL),
      loader.loadAsync(SKY_STATION_URL),
      fetch(SKY_STATION_GROUND_URL).then((response) => {
        if (!response.ok) throw new Error(`ground ${response.status}`);
        return response.json() as Promise<GroundFile>;
      }),
    ])
      .then(([backdrop, station, ground]) => {
        if (cancelled || !holder) return;
        if (backdrop) {
          const sky = placeBackdrop(backdrop.scene);
          holder.add(sky);
          added.push(sky);
        }
        prepareStation(station.scene);
        holder.add(station.scene);
        added.push(station.scene);
        const heights = new Float32Array(ground.h.length);
        ground.h.forEach((value, index) => {
          heights[index] = value === null ? Number.NaN : value;
        });
        setLoftIslandGround(heights, Uint8Array.from(ground.k), SKY_BLOCKED_CELLS);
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
      for (const object of added) holder?.remove(object);
      mixerRef.current?.stopAllAction();
      mixerRef.current = null;
    };
  }, []);
  useFrame((_, delta) => {
    mixerRef.current?.update(delta);
  });
  return <group ref={groupRef} />;
}

/** Stars for the Skeld's space backdrop: fixed points on a far sphere. */
const SKELD_STARS = (() => {
  const count = 700;
  const positions = new Float32Array(count * 3);
  let seed = 7;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  for (let index = 0; index < count; index += 1) {
    const theta = random() * Math.PI * 2;
    const phi = Math.acos(2 * random() - 1);
    const radius = 80;
    positions[index * 3] = radius * Math.sin(phi) * Math.cos(theta);
    positions[index * 3 + 1] = radius * Math.cos(phi);
    positions[index * 3 + 2] = radius * Math.sin(phi) * Math.sin(theta);
  }
  return positions;
})();

/** A faint nebula for the Skeld's sky (upper right of the overview), drawn once. */
const nebulaTexture = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const context = canvas.getContext("2d")!;
  let seed = 11;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const blobs: Array<[string, number]> = [
    ["120,60,170", 0.22],
    ["60,90,190", 0.17],
    ["170,70,140", 0.08],
  ];
  for (let index = 0; index < 26; index += 1) {
    const [rgb, alpha] = blobs[index % blobs.length];
    const x = 256 + (random() - 0.5) * 300;
    const y = 256 + (random() - 0.5) * 220;
    const radius = 60 + random() * 150;
    const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, `rgba(${rgb},${alpha})`);
    gradient.addColorStop(1, `rgba(${rgb},0)`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, 512, 512);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
};

/** Room lights of the Skeld: light comes from the equipment, not the sky. */
const SKELD_ROOM_LIGHTS: Array<{ at: [number, number, number]; color: string; intensity: number; distance: number }> = [
  { at: [-14.2, 1.1, -0.5], color: "#38e8ff", intensity: 9, distance: 6 }, // Reactor core
  { at: [-11.3, 1.0, -4.6], color: "#4fd8ff", intensity: 5, distance: 4.5 }, // Upper engine
  { at: [-11.3, 1.0, 5.6], color: "#4fd8ff", intensity: 5, distance: 4.5 }, // Lower engine
  { at: [4.3, 1.0, 1.0], color: "#ff6fb8", intensity: 5, distance: 4.5 }, // Admin table
  { at: [4.6, 1.0, -0.2], color: "#5dff9a", intensity: 4, distance: 3.5 }, // Admin screens
  { at: [7.6, 1.0, 4.8], color: "#ff9a3c", intensity: 7, distance: 4.5 }, // Shields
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
 * Tone mapping is ACES at exposure 1.2 (RetroOffice3D).
 */
function SkeldLights() {
  const nebula = useMemo(() => nebulaTexture(), []);
  return (
    <group>
      <mesh renderOrder={-9} frustumCulled={false}>
        <sphereGeometry args={[100, 24, 12]} />
        <meshBasicMaterial color="#000000" side={BackSide} depthWrite={false} fog={false} />
      </mesh>
      <mesh position={[-11, 6, -70]} renderOrder={-8} frustumCulled={false} onUpdate={(mesh) => mesh.lookAt(0, 0, 0)}>
        <planeGeometry args={[80, 80]} />
        <meshBasicMaterial map={nebula} transparent depthWrite={false} fog={false} blending={AdditiveBlending} toneMapped={false} />
      </mesh>
      <points renderOrder={-8} frustumCulled={false}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[SKELD_STARS, 3]} />
        </bufferGeometry>
        <pointsMaterial color="#dfe8ff" size={0.3} sizeAttenuation depthWrite={false} fog={false} />
      </points>
      <ambientLight color="#c8d4ff" intensity={0.49} />
      <hemisphereLight args={["#c8d8ff", "#20242e", 0.49]} />
      <directionalLight position={[6, 14, 8]} color="#dfe6ff" intensity={0.7} />
      {SKELD_ROOM_LIGHTS.map((room, index) => (
        <pointLight key={index} position={room.at} color={room.color} intensity={room.intensity} distance={room.distance} decay={1.5} />
      ))}
      <SkeldSiren />
    </group>
  );
}

/** Everything the Sky Station style draws in place of the office. */
export function SkyStationBackdrop() {
  if (IS_SKELD_STYLE) {
    return (
      <group>
        <SkyStationWorld />
        <SkeldLights />
      </group>
    );
  }
  const [workX, workZ] = SKY_WORK_ISLAND_CENTER;
  const [mainX, mainZ] = SKY_MAIN_ISLAND_CENTER;
  return (
    <group>
      <SkyStationWorld />
      {/* Two soft lights for the desks (the islands are painted, unlit). */}
      <pointLight position={[workX, 4.5, workZ]} color="#fff0f6" intensity={8} distance={12} decay={1.6} />
      <pointLight position={[mainX, 4, mainZ]} color="#e9ddff" intensity={4} distance={10} decay={1.6} />
    </group>
  );
}
