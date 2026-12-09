"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, type RefObject } from "react";
import * as THREE from "three";
import { toWorld } from "@/features/retro-office/core/geometry";
import { getLoftGroundY, getLoftIslandVersion } from "@/features/retro-office/core/loftIsland";
import {
  SKY_DESK_OFFSET,
  SKY_DESK_SEATS,
  SKY_DESK_TOP,
  SKY_DESK_YAW,
  SKY_SIZE,
} from "@/features/retro-office/core/skyStation";
import type { RenderAgent } from "@/features/retro-office/core/types";

/**
 * Sky Station desk magic: when an agent sits at one of the 4 magical desks,
 * that desk wakes up: a soft pink/blue light, a glowing rune ring on the desk
 * top and sparkles drifting up round the crystal ball and hologram. It fades
 * out again when the agent leaves. Everything is made once; each frame only
 * moves and fades it. The lights always exist (intensity 0 when idle) so the
 * scene's shaders never recompile.
 */

const SPARKLES = 7;
/** How close (world) a sitting agent must be to a chair to count as there. */
const SEAT_RADIUS = 0.7;
const PINK = new THREE.Color("#ff8fd8");
const BLUE = new THREE.Color("#7fdcff");

export const glowTexture = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 30);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.3, "rgba(255,190,240,0.75)");
  gradient.addColorStop(1, "rgba(150,200,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  // No cross lines: on the Skeld they read as big faint X marks (AO, 6 Dec 2026).
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

export const runeTexture = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!;
  context.translate(128, 128);
  context.strokeStyle = "rgba(255,220,250,0.95)";
  context.lineWidth = 5;
  context.beginPath();
  context.arc(0, 0, 112, 0, Math.PI * 2);
  context.stroke();
  context.lineWidth = 3;
  context.beginPath();
  context.arc(0, 0, 88, 0, Math.PI * 2);
  context.stroke();
  // A five-point star inside the circles.
  context.beginPath();
  for (let i = 0; i <= 5; i += 1) {
    const angle = -Math.PI / 2 + (i * 4 * Math.PI) / 5;
    const x = Math.cos(angle) * 86;
    const y = Math.sin(angle) * 86;
    if (i === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
  context.stroke();
  // Little dots round the rim.
  context.fillStyle = "rgba(190,235,255,0.95)";
  for (let i = 0; i < 12; i += 1) {
    const angle = (i * Math.PI) / 6;
    context.beginPath();
    context.arc(Math.cos(angle) * 100, Math.sin(angle) * 100, 5, 0, Math.PI * 2);
    context.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

type DeskParts = {
  group: THREE.Group;
  light: THREE.PointLight;
  rune: THREE.Mesh;
  runeMaterial: THREE.MeshBasicMaterial;
  sparkles: THREE.Sprite[];
  sparkleMaterial: THREE.SpriteMaterial;
  halo: THREE.Sprite;
  haloMaterial: THREE.SpriteMaterial;
  seat: [number, number];
  level: number;
  placed: boolean;
};

export function SkyDeskMagic({
  agentLookupRef,
}: {
  agentLookupRef: RefObject<Map<string, RenderAgent>>;
}) {
  const { root, desks } = useMemo(() => {
    const root = new THREE.Group();
    const glow = glowTexture();
    const runes = runeTexture();
    const desks: DeskParts[] = SKY_DESK_SEATS.map((seat, index) => {
      const yaw = SKY_DESK_YAW[index] ?? 0;
      const group = new THREE.Group();
      group.position.set(
        seat[0] + Math.sin(yaw) * SKY_DESK_OFFSET,
        0,
        seat[1] + Math.cos(yaw) * SKY_DESK_OFFSET,
      );
      group.rotation.y = yaw;
      group.scale.setScalar(SKY_SIZE);
      const light = new THREE.PointLight(PINK, 0, 3.2, 1.6);
      light.position.set(0, 0.7, 0);
      group.add(light);
      const runeMaterial = new THREE.MeshBasicMaterial({
        map: runes,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const rune = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), runeMaterial);
      rune.rotation.x = -Math.PI / 2;
      rune.position.y = 0.012;
      rune.renderOrder = 3;
      group.add(rune);
      const sparkleMaterial = new THREE.SpriteMaterial({
        map: glow,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sparkles = Array.from({ length: SPARKLES }, () => {
        const sprite = new THREE.Sprite(sparkleMaterial);
        sprite.scale.setScalar(0.12);
        group.add(sprite);
        return sprite;
      });
      const haloMaterial = new THREE.SpriteMaterial({
        map: glow,
        color: BLUE,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const halo = new THREE.Sprite(haloMaterial);
      halo.scale.setScalar(0.9);
      halo.position.set(-0.12, 0.36, -0.16);
      group.add(halo);
      group.visible = false;
      root.add(group);
      return {
        group,
        light,
        rune,
        runeMaterial,
        sparkles,
        sparkleMaterial,
        halo,
        haloMaterial,
        seat,
        level: 0,
        placed: false,
      };
    });
    return { root, desks };
  }, []);

  useFrame(({ clock }, delta) => {
    const agents = agentLookupRef.current;
    const time = clock.elapsedTime;
    // Debug handle for tests: window.__skyAgents (the live render agents).
    (globalThis as { __skyAgents?: unknown }).__skyAgents = agents;
    desks.forEach((desk, index) => {
      // The ground is known once the station has loaded (cheap lookup).
      desk.placed = getLoftIslandVersion() > 0;
      desk.group.position.y = getLoftGroundY(...canvasOf(desk.seat)) + SKY_DESK_TOP;
      let occupied = false;
      if (agents) {
        for (const agent of agents.values()) {
          // Seated, or working standing at a console (Comms).
          if (agent.state !== "sitting" && !(agent.state === "standing" && agent.status === "working"))
            continue;
          const [wx, , wz] = toWorld(agent.x, agent.y);
          if (Math.hypot(wx - desk.seat[0], wz - desk.seat[1]) < SEAT_RADIUS) {
            occupied = true;
            break;
          }
        }
      }
      const target = occupied && desk.placed ? 1 : 0;
      desk.level += (target - desk.level) * Math.min(1, delta * 2.5);
      const level = desk.level;
      desk.group.visible = level > 0.01;
      if (!desk.group.visible) {
        desk.light.intensity = 0;
        return;
      }
      const phase = time + index * 1.7;
      const pulse = 0.75 + 0.25 * Math.sin(phase * 2.2);
      desk.light.color.copy(PINK).lerp(BLUE, 0.5 + 0.5 * Math.sin(phase * 0.8));
      desk.light.intensity = 3.2 * level * pulse;
      desk.runeMaterial.opacity = 0.75 * level * pulse;
      desk.rune.rotation.z = phase * 0.45;
      desk.rune.scale.setScalar(0.92 + 0.08 * pulse);
      desk.haloMaterial.opacity = 0.35 * level * pulse;
      desk.haloMaterial.color.copy(BLUE).lerp(PINK, 0.5 + 0.5 * Math.sin(phase * 0.8));
      desk.sparkleMaterial.opacity = 0.9 * level;
      desk.sparkles.forEach((sprite, k) => {
        // Each sparkle spirals up from the desk top and starts again.
        const cycle = (time * 0.35 + k / SPARKLES) % 1;
        const angle = k * 2.4 + time * 1.1;
        const radius = 0.25 + 0.25 * cycle;
        sprite.position.set(
          Math.cos(angle) * radius,
          0.1 + cycle * 0.9,
          Math.sin(angle) * radius * 0.6,
        );
        sprite.scale.setScalar(0.05 + 0.1 * Math.sin(Math.PI * cycle));
      });
    });
  });

  return <primitive object={root} />;
}

/** World (x, z) to the canvas point getLoftGroundY reads. */
const canvasOf = ([worldX, worldZ]: [number, number]): [number, number] => {
  // toWorld is (canvas - centre) * scale; invert it with two probes.
  const [ox, , oz] = toWorld(0, 0);
  const [ux, , uz] = toWorld(1, 1);
  return [(worldX - ox) / (ux - ox), (worldZ - oz) / (uz - oz)];
};
