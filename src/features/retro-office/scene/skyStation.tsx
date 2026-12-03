"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useRef } from "react";
import type * as THREE from "three";
import { AnimationMixer, BackSide } from "three";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { setLoftIslandGround } from "@/features/retro-office/core/loftIsland";
import { IS_BATCAVE_STYLE } from "@/features/retro-office/core/officeStyle";
import { SKY_BLOCKED_CELLS } from "@/features/retro-office/core/skyPlaces";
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
      // The Batcave has no cloud sky: a dark cave void is drawn instead.
      IS_BATCAVE_STYLE ? Promise.resolve(null) : loader.loadAsync(SKY_BACKDROP_URL),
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

/**
 * Batcave: a near-black void round the cave (hides the day sky and the night
 * stars) and cave lights, since its materials are lit (PBR), unlike Sky
 * Station's painted islands.
 */
function BatcaveLights() {
  const [workX, workZ] = SKY_WORK_ISLAND_CENTER;
  const [carX, carZ] = SKY_MAIN_ISLAND_CENTER;
  return (
    <group>
      <mesh renderOrder={-9} frustumCulled={false}>
        <sphereGeometry args={[100, 24, 12]} />
        <meshBasicMaterial color="#06070a" side={BackSide} depthWrite={false} fog={false} />
      </mesh>
      <ambientLight color="#8fa6c8" intensity={0.35} />
      {/* Batcomputer glow on the desks. */}
      <pointLight position={[-2.0, 0.6, -0.6]} color="#9cc8ff" intensity={10} distance={9} decay={1.5} />
      <pointLight position={[workX, 1.6, workZ + 1.4]} color="#fff2dc" intensity={6} distance={8} decay={1.5} />
      {/* Lower deck and the bridge. */}
      <pointLight position={[-2.6, 0.4, 4.4]} color="#ffd8a8" intensity={6} distance={8} decay={1.5} />
      <pointLight position={[-6.4, 0.4, 3.4]} color="#c9d6ff" intensity={3} distance={6} decay={1.6} />
      {/* The car turntable. */}
      <pointLight position={[carX, 1.6, carZ]} color="#e6eeff" intensity={10} distance={12} decay={1.4} />
    </group>
  );
}

/** Everything the Sky Station style draws in place of the office. */
export function SkyStationBackdrop() {
  if (IS_BATCAVE_STYLE) {
    return (
      <group>
        <SkyStationWorld />
        <BatcaveLights />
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
