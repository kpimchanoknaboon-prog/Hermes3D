"use client";

/* eslint-disable react-hooks/immutability -- three.js objects built once per instance are animated by mutating them in useFrame, the standard react-three-fiber pattern (no React Compiler here). */
import { createPortal, useFrame, useThree } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import type { RenderAgent } from "@/features/retro-office/core/types";

/**
 * Skeld crewmate effects (AO, 3 Dec 2026). Drawn inside the agent's group
 * (agent-local units: a crewmate is 0.5 tall, facing +z, backpack at -z):
 *  - a hologram ring in the agent's colour under its feet while it works
 *    (desk, MedBay, Electrical, Reactor, Comms, the emergency table);
 *  - a scan ring sweeping up and down the body while it processes
 *    (MedBay QA, Electrical commands, Reactor skills);
 *  - a floating status hologram over the head for the job it is doing;
 *  - a jetpack glow and a fading trail (world space) while it walks.
 * Agents at the emergency table also switch the table's siren on
 * (isSkeldMeetingOn, read by the scene).
 * Everything is made once per agent; each frame only moves and fades it.
 */

export type SkeldActivity = "walk" | "meeting" | "server" | "comms" | "qa" | "gym" | "desk" | null;

const DEMO_CYCLE: SkeldActivity[] = ["desk", "qa", "server", "comms", "gym", "meeting", "walk"];

export function skeldActivity(agent: RenderAgent | undefined): SkeldActivity {
  if (!agent) return null;
  // Debug: `window.__skeldFxDemo = true` cycles every effect (for checking).
  if ((globalThis as { __skeldFxDemo?: boolean }).__skeldFxDemo) {
    let hash = 0;
    for (const char of agent.id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
    return DEMO_CYCLE[(hash + Math.floor(performance.now() / 4000)) % DEMO_CYCLE.length];
  }
  if (agent.state === "walking") return "walk";
  if (agent.interactionTarget === "meeting_room") return "meeting";
  if (agent.serverRoomStage === "terminal") return "server";
  if (agent.smsBoothStage === "typing" || agent.phoneBoothStage === "receiver") return "comms";
  if (agent.qaLabStage === "station") return "qa";
  if (agent.gymStage === "workout" || agent.state === "working_out") return "gym";
  if (agent.state === "sitting") return "desk";
  return null;
}

/** True while the agent is busy at a place (not walking, not idle). */
export const isSkeldWorking = (activity: SkeldActivity) =>
  activity !== null && activity !== "walk";

// Agents standing at the emergency table, with the last time each was seen.
const meetingSeen = new Map<string, number>();
export const isSkeldMeetingOn = () => {
  const now = performance.now();
  for (const [id, at] of meetingSeen) {
    if (now - at < 1200) return true;
    meetingSeen.delete(id);
  }
  return false;
};

const ICON_GLYPH: Record<Exclude<SkeldActivity, null | "walk">, string[]> = {
  server: ["⚡"],
  comms: ["📡"],
  qa: ["🔍"],
  gym: ["✨"],
  desk: ["💻"],
  meeting: ["❗", "💡"],
};

const textureCache = new Map<string, THREE.Texture>();
const iconTexture = (glyph: string) => {
  let texture = textureCache.get(glyph);
  if (texture) return texture;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  // No frame behind the emoji (AO, 3 Dec 2026); a soft shadow keeps it legible.
  context.shadowColor = "rgba(0,0,0,0.45)";
  context.shadowBlur = 8;
  context.shadowOffsetY = 2;
  context.font = '58px "Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(glyph, 64, 68);
  texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(glyph, texture);
  return texture;
};

let glowTex: THREE.Texture | null = null;
const glowTexture = () => {
  if (glowTex) return glowTex;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 31);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.35, "rgba(255,255,255,0.55)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(canvas);
  return glowTex;
};

let ringTex: THREE.Texture | null = null;
/** A dashed hologram ring (alpha), drawn once. */
const ringTexture = () => {
  if (ringTex) return ringTex;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const context = canvas.getContext("2d")!;
  context.translate(128, 128);
  context.strokeStyle = "rgba(255,255,255,0.95)";
  context.lineWidth = 7;
  context.beginPath();
  context.arc(0, 0, 112, 0, Math.PI * 2);
  context.stroke();
  context.lineWidth = 10;
  for (let index = 0; index < 12; index += 1) {
    const start = (index / 12) * Math.PI * 2;
    context.beginPath();
    context.arc(0, 0, 92, start, start + 0.32);
    context.stroke();
  }
  context.lineWidth = 3;
  context.beginPath();
  context.arc(0, 0, 70, 0, Math.PI * 2);
  context.stroke();
  ringTex = new THREE.CanvasTexture(canvas);
  return ringTex;
};

const TRAIL = 14;
const TRAIL_LIFE = 0.55;
/** The crewmate is drawn at 0.4 tall now; these effects were laid out for 0.5. */
const BODY_K = 0.8;
const BACKPACK = new THREE.Vector3(0, 0.2, -0.16).multiplyScalar(BODY_K);
const SCANNING = new Set<SkeldActivity>(["qa", "server", "gym"]);

export function SkeldAgentFx({
  agentId,
  tint,
  getAgent,
  groupRef,
}: {
  agentId: string;
  tint: string;
  getAgent: () => RenderAgent | undefined;
  groupRef: RefObject<THREE.Group | null>;
}) {
  const scene = useThree((state) => state.scene);
  const colour = useMemo(() => new THREE.Color(tint), [tint]);
  const parts = useMemo(() => {
    const additive = (map: THREE.Texture, color: THREE.Color | string) =>
      new THREE.MeshBasicMaterial({
        map,
        color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      });
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), additive(ringTexture(), colour));
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.012;
    const scan = new THREE.Mesh(
      new THREE.RingGeometry(0.2, 0.235, 40),
      additive(glowTexture(), "#7ff4ff"),
    );
    scan.rotation.x = -Math.PI / 2;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.21, 0.21, 0.62, 28, 1, true),
      new THREE.MeshBasicMaterial({
        color: "#5fe8ff",
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    );
    beam.position.y = 0.31;
    const icon = new THREE.Sprite(
      new THREE.SpriteMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false }),
    );
    icon.scale.setScalar(0.17);
    const jet = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTexture(),
        color: "#9fe8ff",
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    );
    jet.position.copy(BACKPACK);
    jet.scale.setScalar(0.14);
    const trail = Array.from({ length: TRAIL }, () => {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: glowTexture(),
          color: "#8fdcff",
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          toneMapped: false,
        }),
      );
      sprite.visible = false;
      return { sprite, age: TRAIL_LIFE };
    });
    return { ring, scan, beam, icon, jet, trail };
  }, [colour]);
  const state = useRef({ fade: 0, scanFade: 0, iconFade: 0, emitIn: 0, next: 0, glyph: "" });
  const tmp = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    const t = clock.elapsedTime;
    const memo = state.current;
    const activity = skeldActivity(getAgent());
    if (activity === "meeting") meetingSeen.set(agentId, performance.now());
    const working = isSkeldWorking(activity);
    const ease = 1 - Math.exp(-delta * 6);
    memo.fade += ((working ? 1 : 0) - memo.fade) * ease;
    memo.scanFade += ((SCANNING.has(activity) ? 1 : 0) - memo.scanFade) * ease;
    memo.iconFade += ((working ? 1 : 0) - memo.iconFade) * ease;

    const { ring, scan, beam, icon, jet, trail } = parts;
    (ring.material as THREE.MeshBasicMaterial).opacity = memo.fade * (0.75 + Math.sin(t * 3) * 0.15);
    ring.rotation.z = t * 0.9;
    ring.visible = memo.fade > 0.01;

    const sweep = (Math.sin(t * 2.2) + 1) / 2;
    scan.position.y = 0.02 + sweep * 0.5;
    (scan.material as THREE.MeshBasicMaterial).opacity = memo.scanFade * 0.9;
    scan.visible = memo.scanFade > 0.01;
    (beam.material as THREE.MeshBasicMaterial).opacity = memo.scanFade * 0.07;
    beam.visible = scan.visible;

    if (working && activity) {
      const glyphs = ICON_GLYPH[activity as keyof typeof ICON_GLYPH];
      const glyph = glyphs[Math.floor(t / 0.7) % glyphs.length];
      if (glyph !== memo.glyph) {
        memo.glyph = glyph;
        (icon.material as THREE.SpriteMaterial).map = iconTexture(glyph);
        (icon.material as THREE.SpriteMaterial).needsUpdate = true;
      }
    }
    (icon.material as THREE.SpriteMaterial).opacity = memo.iconFade;
    icon.visible = memo.iconFade > 0.01 && memo.glyph !== "";
    // Just above the nameplate (body 0.4 + plate at 0.53).
    icon.position.y = 0.68 + Math.sin(t * 2.4) * 0.015;

    const walking = activity === "walk";
    (jet.material as THREE.SpriteMaterial).opacity = walking ? 0.55 + Math.random() * 0.3 : 0;
    jet.visible = walking;

    // Trail: puffs left behind at the backpack, in world space.
    const group = groupRef.current;
    memo.emitIn -= delta;
    if (walking && group && memo.emitIn <= 0) {
      memo.emitIn = 0.045;
      const puff = trail[memo.next];
      memo.next = (memo.next + 1) % TRAIL;
      tmp.copy(BACKPACK);
      tmp.z -= 0.04;
      group.localToWorld(tmp);
      puff.sprite.position.copy(tmp);
      puff.age = 0;
      puff.sprite.visible = true;
    }
    for (const puff of trail) {
      if (puff.age >= TRAIL_LIFE) {
        puff.sprite.visible = false;
        continue;
      }
      puff.age += delta;
      const life = Math.min(1, puff.age / TRAIL_LIFE);
      (puff.sprite.material as THREE.SpriteMaterial).opacity = (1 - life) * 0.45;
      // World units: the agent group is scaled ~1.75.
      puff.sprite.scale.setScalar((0.12 + life * 0.22) * 1.75);
      puff.sprite.position.y += delta * 0.15;
    }
  });

  return (
    <>
      <group scale={BODY_K}>
        <primitive object={parts.ring} />
        <primitive object={parts.scan} />
        <primitive object={parts.beam} />
        <primitive object={parts.jet} />
      </group>
      <primitive object={parts.icon} />
      {createPortal(
        <>
          {parts.trail.map((puff, index) => (
            <primitive key={index} object={puff.sprite} />
          ))}
        </>,
        scene,
      )}
    </>
  );
}
