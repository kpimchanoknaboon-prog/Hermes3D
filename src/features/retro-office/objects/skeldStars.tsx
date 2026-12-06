"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";

/**
 * Twinkling stars round the Skeld (AO, 5 Dec 2026). The space picture
 * behind the ship is dark and still, so a shell of stars is drawn in front
 * of it: many faint pin-points, some a little bigger with a soft glow.
 * Each breathes at its own pace
 * and now and then flashes. The shell follows the camera, so it reads as
 * far-away sky and never comes closer when zooming.
 *
 * Lighter since 6 Dec 2026 (AO): 10% fewer stars, no big sparkle stars, and
 * a slower, calmer twinkle.
 */

const COUNT = 3060;
const RADIUS = 150;

/** A small fixed-seed random, so the sky is the same on every load. */
const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

const PALETTE = [
  [1, 1, 1],
  [0.78, 0.86, 1],
  [1, 0.94, 0.8],
  [0.92, 0.8, 1],
  [1, 0.82, 0.9],
];

const buildStars = () => {
  const random = seeded(20261205);
  const positions = new Float32Array(COUNT * 3);
  const colours = new Float32Array(COUNT * 3);
  const sizes = new Float32Array(COUNT);
  const phases = new Float32Array(COUNT);
  const speeds = new Float32Array(COUNT);
  for (let index = 0; index < COUNT; index++) {
    // Even over the sphere.
    const u = random() * 2 - 1;
    const angle = random() * Math.PI * 2;
    const ring = Math.sqrt(1 - u * u);
    positions.set([Math.cos(angle) * ring * RADIUS, u * RADIUS, Math.sin(angle) * ring * RADIUS], index * 3);
    // Pin-points, a few a little bigger.
    // About 30% smaller than at first: calmer on the eye (AO, 6 Dec 2026).
    sizes[index] = 1.5 + Math.pow(random(), 2.5) * 2.8;
    const tint = random() < 0.72 ? PALETTE[0] : PALETTE[1 + Math.floor(random() * (PALETTE.length - 1))];
    const level = 0.7 + random() * 0.5;
    colours.set([tint[0] * level, tint[1] * level, tint[2] * level], index * 3);
    phases[index] = random() * Math.PI * 2;
    // Half the old pace: a slow, calm twinkle.
    speeds[index] = 0.3 + random() * 1.1;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("colour", new THREE.BufferAttribute(colours, 3));
  geometry.setAttribute("size", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("phase", new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute("speed", new THREE.BufferAttribute(speeds, 1));
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), RADIUS * 1.1);
  return geometry;
};

const vertexShader = /* glsl */ `
  attribute vec3 colour;
  attribute float size;
  attribute float phase;
  attribute float speed;
  uniform float time;
  uniform float pixelRatio;
  varying vec3 vColour;
  void main() {
    // A slow breath, and now and then a short bright flash.
    float breath = 0.6 + 0.4 * sin(time * speed + phase);
    float flash = pow(max(0.0, sin(time * speed * 0.37 + phase * 3.1)), 24.0);
    float level = breath + flash * 0.5;
    vColour = colour * level;
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * view;
    gl_PointSize = size * (0.9 + 0.15 * breath + 0.25 * flash) * pixelRatio;
  }
`;

const fragmentShader = /* glsl */ `
  varying vec3 vColour;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float d = length(p) * 2.0;
    if (d > 1.0) discard;
    // A sharp core and a soft glow round it.
    float core = smoothstep(0.42, 0.0, d);
    float glow = exp(-d * d * 5.0) * 0.7;
    float light = core + glow;
    gl_FragColor = vec4(vColour * light, 1.0);
  }
`;

export function SkeldStars() {
  const geometry = useMemo(() => buildStars(), []);
  const camera = useThree((state) => state.camera);
  const pixelRatio = useThree((state) => state.viewport.dpr);
  const points = useRef<THREE.Points>(null);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { time: { value: 0 }, pixelRatio: { value: 1 } },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [],
  );
  useEffect(() => () => {
    geometry.dispose();
    material.dispose();
  }, [geometry, material]);
  useFrame(({ clock }) => {
    const stars = points.current;
    if (!stars) return;
    const { uniforms } = stars.material as THREE.ShaderMaterial;
    uniforms.time.value = clock.elapsedTime;
    uniforms.pixelRatio.value = pixelRatio;
    stars.position.copy(camera.position);
  });
  return <points ref={points} geometry={geometry} material={material} frustumCulled={false} renderOrder={-10} />;
}
