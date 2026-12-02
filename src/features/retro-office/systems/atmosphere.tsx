"use client";

// Atmosphere and cinematic rendering systems for the immersive office:
// image-based lighting from a bundled CC0 HDRI sky, a physically-plausible
// sun rig with soft shadows, depth fog, a slow daylight drift, exterior
// grounds (plaza apron, lawn, trees), drifting dust motes, and the
// post-processing chain (ambient occlusion, bloom, vignette, filmic tone
// mapping, SMAA, follow-cam depth of field).

import { Environment, RoundedBox, Stars } from "@react-three/drei";
import { IS_LOFT_STYLE } from "@/features/retro-office/core/officeStyle";
import { useSkyMode } from "@/features/retro-office/core/skyMode";
import { useFrame } from "@react-three/fiber";
import {
  Bloom,
  DepthOfField,
  EffectComposer,
  N8AO,
  SMAA,
  ToneMapping,
  Vignette,
} from "@react-three/postprocessing";
import type { DepthOfFieldEffect } from "postprocessing";
import { ToneMappingMode } from "postprocessing";
import { Suspense, useMemo, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import type { GraphicsQualityConfig } from "@/features/retro-office/core/graphicsQuality";
import {
  CANVAS_H,
  CANVAS_W,
  SCALE,
  WORLD_H,
  WORLD_W,
} from "@/features/retro-office/core/constants";
import {
  LOCAL_OFFICE_CANVAS_HEIGHT,
  LOCAL_OFFICE_CANVAS_WIDTH,
} from "@/features/retro-office/core/district";
import { toWorld } from "@/features/retro-office/core/geometry";
import {
  getConcreteTextures,
  withRepeat,
} from "@/features/retro-office/core/proceduralTextures";

export const OFFICE_ENVIRONMENT_HDR = "/office-assets/env/office_env_1k.hdr";

/** Half-extent of the sun shadow frustum — covers the whole district. */
const SHADOW_EXTENT = Math.max(WORLD_W, WORLD_H) * 0.72;

/** Period of the subtle daylight drift, in seconds. */
const DAYLIGHT_DRIFT_PERIOD = 480;

const SUN_BASE_POSITION = new THREE.Vector3(16, 24, 13);
const SUN_WARM = new THREE.Color("#ffe3bd");
const SUN_NEUTRAL = new THREE.Color("#fff4e4");

/** Deterministic hash so the exterior looks identical across sessions. */
const hash1 = (n: number) => {
  let h = (n + 1) * 374761393;
  h = (h ^ (h >> 13)) * 1274126177;
  h ^= h >> 16;
  return (h >>> 0) / 4294967295;
};

/**
 * Slowly drifts the sun between a warm golden tone and neutral daylight so
 * the office feels alive without ever leaving flattering light. Kept subtle
 * on purpose — hard day/night swings fight the fixed HDRI sky.
 */
function DaylightDrift({
  sunRef,
}: {
  sunRef: MutableRefObject<THREE.DirectionalLight | null>;
}) {
  const elapsedRef = useRef(0);

  useFrame((_, delta) => {
    const sun = sunRef.current;
    if (!sun) return;
    elapsedRef.current += delta;
    const phase =
      (Math.sin((elapsedRef.current / DAYLIGHT_DRIFT_PERIOD) * Math.PI * 2) + 1) / 2;
    sun.intensity = 3.05 + phase * 0.5;
    sun.color.copy(SUN_WARM).lerp(SUN_NEUTRAL, phase);
    // Sun swings a few degrees across the sky over the drift period.
    const sway = (phase - 0.5) * 6;
    sun.position.set(
      SUN_BASE_POSITION.x + sway,
      SUN_BASE_POSITION.y,
      SUN_BASE_POSITION.z - sway * 0.5,
    );
  });

  return null;
}

/** Simple procedural park tree: tapered trunk plus a clustered canopy. */
function ParkTree({
  position,
  scale,
  seed,
}: {
  position: [number, number, number];
  scale: number;
  seed: number;
}) {
  const canopyColors = ["#4d7038", "#5a7f40", "#446331"];
  const lean = (hash1(seed * 7) - 0.5) * 0.14;

  return (
    <group position={position} scale={[scale, scale, scale]} rotation={[0, 0, lean]}>
      <mesh position={[0, 0.8, 0]} castShadow>
        <cylinderGeometry args={[0.09, 0.14, 1.6, 8]} />
        <meshStandardMaterial color="#5d4a36" roughness={0.95} />
      </mesh>
      {[0, 1, 2].map((index) => {
        const angle = hash1(seed * 13 + index) * Math.PI * 2;
        const spread = 0.28 + hash1(seed * 17 + index) * 0.2;
        return (
          <mesh
            key={index}
            position={[
              Math.cos(angle) * spread * 0.6,
              1.7 + index * 0.34,
              Math.sin(angle) * spread * 0.6,
            ]}
            castShadow
          >
            <sphereGeometry args={[0.85 - index * 0.16, 12, 10]} />
            <meshStandardMaterial
              color={canopyColors[(seed + index) % canopyColors.length]}
              roughness={1}
            />
          </mesh>
        );
      })}
    </group>
  );
}

const DUST_COUNT = 220;

/**
 * Faint warm dust motes drifting through the office air — invisible from
 * afar, magical up close and in follow-cam.
 */
function DustMotes({
  centerX,
  centerZ,
  extentX,
  extentZ,
}: {
  centerX: number;
  centerZ: number;
  extentX: number;
  extentZ: number;
}) {
  const pointsRef = useRef<THREE.Points>(null);
  const { positions, speeds, phases } = useMemo(() => {
    const positionsArray = new Float32Array(DUST_COUNT * 3);
    const speedsArray = new Float32Array(DUST_COUNT);
    const phasesArray = new Float32Array(DUST_COUNT);
    for (let index = 0; index < DUST_COUNT; index += 1) {
      positionsArray[index * 3] = centerX + (hash1(index * 3 + 1) - 0.5) * extentX;
      positionsArray[index * 3 + 1] = 0.15 + hash1(index * 3 + 2) * 2.1;
      positionsArray[index * 3 + 2] = centerZ + (hash1(index * 3 + 3) - 0.5) * extentZ;
      speedsArray[index] = 0.02 + hash1(index * 5 + 4) * 0.05;
      phasesArray[index] = hash1(index * 7 + 5) * Math.PI * 2;
    }
    return { positions: positionsArray, speeds: speedsArray, phases: phasesArray };
  }, [centerX, centerZ, extentX, extentZ]);

  useFrame(({ clock }) => {
    const points = pointsRef.current;
    if (!points) return;
    const attribute = points.geometry.getAttribute("position") as THREE.BufferAttribute;
    const array = attribute.array as Float32Array;
    const time = clock.elapsedTime;
    for (let index = 0; index < DUST_COUNT; index += 1) {
      let y = array[index * 3 + 1] + speeds[index] * 0.016;
      if (y > 2.4) y = 0.15;
      array[index * 3 + 1] = y;
      array[index * 3] += Math.sin(time * 0.3 + phases[index]) * 0.0006;
      array[index * 3 + 2] += Math.cos(time * 0.24 + phases[index]) * 0.0006;
    }
    attribute.needsUpdate = true;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color="#ffe9c4"
        size={0.032}
        sizeAttenuation
        transparent
        opacity={0.32}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

/* ------------------------------------------------------------------ */
/* Night mode: starry sky, floating island, warm lamp light.           */
/* ------------------------------------------------------------------ */

const NIGHT_SKY_TOP = new THREE.Color("#121842");
const NIGHT_SKY_HORIZON = new THREE.Color("#4a5aa6");

/** Big inside-out sphere with a vertical navy gradient. */
function NightSkyDome() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          top: { value: NIGHT_SKY_TOP },
          horizon: { value: NIGHT_SKY_HORIZON },
        },
        vertexShader: [
          "varying vec3 vDir;",
          "void main() {",
          "  vDir = normalize(position);",
          "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
          "}",
        ].join("\n"),
        fragmentShader: [
          "uniform vec3 top;",
          "uniform vec3 horizon;",
          "varying vec3 vDir;",
          "void main() {",
          "  float t = smoothstep(-0.35, 0.75, vDir.y);",
          "  gl_FragColor = vec4(mix(horizon, top, t), 1.0);",
          "}",
        ].join("\n"),
      }),
    [],
  );
  return (
    <mesh material={material} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[220, 32, 16]} />
    </mesh>
  );
}

/** Thick rounded slab under the office with a glass railing round the edge. */
function FloatingIsland({
  centerX,
  centerZ,
  width,
  depth,
}: {
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
}) {
  const margin = 1.4;
  const w = width + margin * 2;
  const d = depth + margin * 2;
  const railHeight = 0.42;
  const railInset = 0.22;
  const rails: Array<{ pos: [number, number, number]; size: [number, number, number] }> = [
    { pos: [0, railHeight / 2, -d / 2 + railInset], size: [w - railInset * 2, railHeight, 0.04] },
    { pos: [0, railHeight / 2, d / 2 - railInset], size: [w - railInset * 2, railHeight, 0.04] },
    { pos: [-w / 2 + railInset, railHeight / 2, 0], size: [0.04, railHeight, d - railInset * 2] },
    { pos: [w / 2 - railInset, railHeight / 2, 0], size: [0.04, railHeight, d - railInset * 2] },
  ];
  return (
    <group position={[centerX, 0, centerZ]}>
      {/* Terrace deck around the office. */}
      <mesh position={[0, -0.04, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[w - 0.1, d - 0.1]} />
        <meshStandardMaterial color="#dfe3ee" roughness={0.9} metalness={0} />
      </mesh>
      {/* Main slab. */}
      <RoundedBox args={[w, 1.1, d]} radius={0.45} smoothness={4} position={[0, -0.6, 0]} receiveShadow>
        <meshStandardMaterial color="#e4e8f3" roughness={0.75} metalness={0} />
      </RoundedBox>
      {/* Smaller, darker underside so it reads as floating. */}
      <RoundedBox args={[w * 0.9, 0.9, d * 0.86]} radius={0.4} smoothness={4} position={[0, -1.45, 0]}>
        <meshStandardMaterial color="#aab3cc" roughness={0.85} metalness={0} />
      </RoundedBox>
      {/* Glass railing + slim white cap. */}
      {rails.map((rail, index) => (
        <group key={index}>
          <mesh position={rail.pos}>
            <boxGeometry args={rail.size} />
            <meshStandardMaterial
              color="#dcecff"
              transparent
              opacity={0.16}
              roughness={0.1}
              metalness={0.1}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[rail.pos[0], railHeight + 0.015, rail.pos[2]]}>
            <boxGeometry args={[rail.size[0] + 0.02, 0.03, rail.size[2] + 0.02]} />
            <meshStandardMaterial color="#f4f6fb" roughness={0.4} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/**
 * Loft style: the office floor is a hexagon (corners pointing along x) with a
 * low glass railing and white cap on each side, standing on the round dome
 * island. Radius is the smallest hexagon that holds the office plus a margin.
 */
function HexOfficeFloor({
  centerX,
  centerZ,
  width,
  depth,
}: {
  centerX: number;
  centerZ: number;
  width: number;
  depth: number;
}) {
  const radius = width / 2 + depth / 2 / Math.tan(Math.PI / 3) + 1;
  const railHeight = 0.42;
  const railInset = 0.18;
  const sides = Array.from({ length: 6 }, (_, index) => {
    const a0 = (index * Math.PI) / 3;
    const a1 = ((index + 1) * Math.PI) / 3;
    const r = radius - railInset;
    const x0 = Math.cos(a0) * r;
    const z0 = -Math.sin(a0) * r;
    const x1 = Math.cos(a1) * r;
    const z1 = -Math.sin(a1) * r;
    return {
      pos: [(x0 + x1) / 2, 0, (z0 + z1) / 2] as [number, number, number],
      rotY: -Math.atan2(z1 - z0, x1 - x0),
      length: Math.hypot(x1 - x0, z1 - z0),
    };
  });
  return (
    <group position={[centerX, 0, centerZ]}>
      <mesh position={[0, 0.012, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[radius, 6]} />
        <meshStandardMaterial color="#2a2b31" roughness={0.82} metalness={0.05} />
      </mesh>
      {sides.map((side, index) => (
        <group key={index} position={side.pos} rotation={[0, side.rotY, 0]}>
          <mesh position={[0, railHeight / 2, 0]}>
            <boxGeometry args={[side.length, railHeight, 0.04]} />
            <meshStandardMaterial
              color="#dcecff"
              transparent
              opacity={0.16}
              roughness={0.1}
              metalness={0.1}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, railHeight + 0.015, 0]}>
            <boxGeometry args={[side.length + 0.06, 0.03, 0.06]} />
            <meshStandardMaterial color="#f4f6fb" roughness={0.4} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/** Warm pools of light from the floor lamps (no shadows, capped count). */
function NightLampLights({ lamps }: { lamps: Array<[number, number]> }) {
  return (
    <>
      {lamps.map(([x, z], index) => (
        <group key={index} position={[x, 0, z]}>
          <pointLight position={[0, 1.15, 0]} color="#ffb15e" intensity={5} distance={5.5} decay={1.6} />
          {/* Bulb glow (picked up by bloom). */}
          <mesh position={[0, 1.18, 0]}>
            <sphereGeometry args={[0.07, 12, 10]} />
            <meshStandardMaterial
              color="#ffd59a"
              emissive="#ffb766"
              emissiveIntensity={4}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
    </>
  );
}

export function SceneAtmosphere({
  config,
  remoteOfficeEnabled = true,
  nightLamps = [],
}: {
  config: GraphicsQualityConfig;
  remoteOfficeEnabled?: boolean;
  /** World [x, z] of floor lamps; lit warm in night mode. */
  nightLamps?: Array<[number, number]>;
}) {
  const skyMode = useSkyMode();
  const sunRef = useRef<THREE.DirectionalLight | null>(null);
  const apronConcrete = useMemo(
    () => withRepeat(getConcreteTextures(), 12, 12),
    [],
  );

  // The active grounds match the district when the remote office is shown,
  // otherwise just the local office footprint.
  const [districtCenterX, , districtCenterZ] = toWorld(CANVAS_W / 2, CANVAS_H / 2);
  const [localCenterX, , localCenterZ] = toWorld(
    LOCAL_OFFICE_CANVAS_WIDTH / 2,
    LOCAL_OFFICE_CANVAS_HEIGHT / 2,
  );
  const groundCenterX = remoteOfficeEnabled ? districtCenterX : localCenterX;
  const groundCenterZ = remoteOfficeEnabled ? districtCenterZ : localCenterZ;
  const groundWidth = remoteOfficeEnabled ? CANVAS_W * SCALE : LOCAL_OFFICE_CANVAS_WIDTH * SCALE;
  const groundHeight = remoteOfficeEnabled
    ? CANVAS_H * SCALE
    : LOCAL_OFFICE_CANVAS_HEIGHT * SCALE;

  const trees = useMemo(() => {
    const halfWidth = groundWidth / 2;
    const halfHeight = groundHeight / 2;
    const list: Array<{ position: [number, number, number]; scale: number; seed: number }> = [];
    const count = 18;
    for (let index = 0; index < count; index += 1) {
      const angle = ((index + 0.5) / count) * Math.PI * 2;
      const ringX = halfWidth + 6 + hash1(index * 11) * 10;
      const ringZ = halfHeight + 6 + hash1(index * 19) * 10;
      list.push({
        position: [
          groundCenterX + Math.cos(angle) * ringX,
          0,
          groundCenterZ + Math.sin(angle) * ringZ,
        ],
        scale: 0.85 + hash1(index * 23) * 0.7,
        seed: index + 1,
      });
    }
    return list;
  }, [groundCenterX, groundCenterZ, groundWidth, groundHeight]);

  if (skyMode === "night") {
    return (
      <>
        <NightSkyDome />
        <Stars radius={120} depth={60} count={2200} factor={4} saturation={0} fade speed={0.4} />
        <Suspense fallback={null}>
          <Environment
            key="night-env"
            files={OFFICE_ENVIRONMENT_HDR}
            environmentIntensity={0.22}
            environmentRotation={[0, Math.PI * 0.85, 0]}
          />
        </Suspense>
        <hemisphereLight args={["#9fb0e6", "#3a3550", 0.75]} />
        <ambientLight color="#ffd9b0" intensity={0.18} />
        {/* Cool moonlight with soft shadows. */}
        <directionalLight
          position={SUN_BASE_POSITION.toArray()}
          intensity={1.5}
          color="#c4d0ff"
          castShadow
          shadow-mapSize={[config.shadowMapSize, config.shadowMapSize]}
          shadow-bias={-0.00015}
          shadow-normalBias={0.025}
          shadow-radius={4}
          shadow-camera-left={-SHADOW_EXTENT}
          shadow-camera-right={SHADOW_EXTENT}
          shadow-camera-top={SHADOW_EXTENT}
          shadow-camera-bottom={-SHADOW_EXTENT}
          shadow-camera-near={1}
          shadow-camera-far={90}
        />
        {IS_LOFT_STYLE && !remoteOfficeEnabled ? (
          <HexOfficeFloor
            centerX={groundCenterX}
            centerZ={groundCenterZ}
            width={groundWidth}
            depth={groundHeight}
          />
        ) : (
          <FloatingIsland
            centerX={groundCenterX}
            centerZ={groundCenterZ}
            width={groundWidth}
            depth={groundHeight}
          />
        )}
        <NightLampLights lamps={nightLamps} />
        <DustMotes
          centerX={groundCenterX}
          centerZ={groundCenterZ}
          extentX={groundWidth * 0.9}
          extentZ={groundHeight * 0.9}
        />
      </>
    );
  }

  return (
    <>
      {/* Depth fog — pushes the far grounds into soft haze for scale. */}
      <fog attach="fog" args={["#c3cedb", 58, 165]} />

      {/* Sky + image-based lighting from the bundled CC0 HDRI. */}
      <Suspense fallback={null}>
        <Environment
          key="day-env"
          files={OFFICE_ENVIRONMENT_HDR}
          background
          backgroundBlurriness={0.04}
          backgroundIntensity={1}
          environmentIntensity={0.55}
          backgroundRotation={[0, Math.PI * 0.85, 0]}
          environmentRotation={[0, Math.PI * 0.85, 0]}
        />
      </Suspense>

      {/* Sky/ground bounce fill. */}
      <hemisphereLight args={["#cfe0f4", "#8a6b4d", 0.38]} />

      {/* Warm key sun with tight, high-resolution soft shadows. */}
      <directionalLight
        ref={sunRef}
        position={SUN_BASE_POSITION.toArray()}
        intensity={3.3}
        color="#ffedd2"
        castShadow
        shadow-mapSize={[config.shadowMapSize, config.shadowMapSize]}
        shadow-bias={-0.00015}
        shadow-normalBias={0.025}
        shadow-radius={4}
        shadow-camera-left={-SHADOW_EXTENT}
        shadow-camera-right={SHADOW_EXTENT}
        shadow-camera-top={SHADOW_EXTENT}
        shadow-camera-bottom={-SHADOW_EXTENT}
        shadow-camera-near={1}
        shadow-camera-far={90}
      />

      {/* Cool sky fill from the opposite side — lifts shadowed faces. */}
      <directionalLight position={[-14, 12, -10]} intensity={0.55} color="#a7c4ef" />

      {/* Concrete plaza apron directly around the building. */}
      <mesh
        position={[groundCenterX, -0.045, groundCenterZ]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <planeGeometry args={[groundWidth + 9, groundHeight + 9]} />
        <meshStandardMaterial
          color="#9a998f"
          map={apronConcrete.map}
          roughnessMap={apronConcrete.roughnessMap}
          normalMap={apronConcrete.normalMap}
          normalScale={[0.5, 0.5]}
          roughness={1}
          metalness={0}
        />
      </mesh>

      {/* Vast lawn so the office sits on land instead of floating in the
          sky — the fog fades it into the horizon. */}
      <mesh position={[0, -0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[420, 48]} />
        <meshStandardMaterial color="#55654a" roughness={1} metalness={0} />
      </mesh>

      {/* Park trees ringing the campus. */}
      {trees.map((tree) => (
        <ParkTree
          key={tree.seed}
          position={tree.position}
          scale={tree.scale}
          seed={tree.seed}
        />
      ))}

      {/* Drifting dust motes over the office interior. */}
      <DustMotes
        centerX={groundCenterX}
        centerZ={groundCenterZ}
        extentX={groundWidth * 0.9}
        extentZ={groundHeight * 0.9}
      />

      <DaylightDrift sunRef={sunRef} />
    </>
  );
}

/**
 * Keeps the depth-of-field focus locked on the followed agent by measuring
 * the camera-to-focus-point distance each frame.
 */
function FollowFocusUpdater({
  dofRef,
  focusPointRef,
}: {
  dofRef: MutableRefObject<DepthOfFieldEffect | null>;
  focusPointRef: MutableRefObject<THREE.Vector3>;
}) {
  useFrame(({ camera }) => {
    const dof = dofRef.current;
    if (!dof) return;
    const distance = camera.position.distanceTo(focusPointRef.current);
    dof.cocMaterial.worldFocusDistance = distance;
  });
  return null;
}

export function ScenePostFx({
  config,
  followActive,
  followFocusPointRef,
}: {
  config: GraphicsQualityConfig;
  followActive: boolean;
  followFocusPointRef: MutableRefObject<THREE.Vector3>;
}) {
  const dofRef = useRef<DepthOfFieldEffect | null>(null);
  const showDof = followActive && config.followDepthOfField;

  if (!config.postProcessing) return null;

  return (
    <>
      {showDof ? (
        <FollowFocusUpdater dofRef={dofRef} focusPointRef={followFocusPointRef} />
      ) : null}
      <EffectComposer multisampling={0}>
        {config.ambientOcclusion ? (
          <N8AO
            halfRes
            depthAwareUpsampling
            quality={config.aoQuality}
            aoRadius={0.5}
            distanceFalloff={0.8}
            intensity={2.4}
          />
        ) : (
          <></>
        )}
        {config.bloom ? (
          <Bloom
            mipmapBlur
            intensity={0.5}
            luminanceThreshold={1.05}
            luminanceSmoothing={0.25}
          />
        ) : (
          <></>
        )}
        {showDof ? (
          <DepthOfField
            ref={dofRef}
            worldFocusDistance={2.2}
            worldFocusRange={1.6}
            bokehScale={4}
            focalLength={0.06}
          />
        ) : (
          <></>
        )}
        <Vignette eskil={false} offset={0.26} darkness={0.55} />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        {config.smaa ? <SMAA /> : <></>}
      </EffectComposer>
    </>
  );
}
