"use client";

import { IS_SKELD_STYLE } from "@/features/retro-office/core/officeStyle";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type RefObject } from "react";
import * as THREE from "three";
import { getLoftGroundY } from "@/features/retro-office/core/loftIsland";
import type { RenderAgent } from "@/features/retro-office/core/types";
import { toWorld } from "@/features/retro-office/core/geometry";
import { getLoftHuddle } from "@/features/retro-office/systems/loftHuddle";

/**
 * Loft chat huddle effects: thin light beams from the speaker to each
 * listener with a little glowing packet running along them, an emote over the
 * speaker's head (changes every turn) and sparkles circling above the group.
 * Everything is made once and only moved / shown each frame.
 */

const MAX_BEAMS = 4;
const SPARKLES = 5;
const EMOTES = ["💬", "💡", "✨", "😄", "👍", "🤔", "🎯", "💭"];
/** Height (world) of the beams: about chest height of a loft agent. */
const BEAM_Y = 1.25;
/** Height of the emote above the ground under the speaker. */
// The Skeld's crewmates are 0.7 tall: keep the emote just over the
// nameplate there (AO, 3 Dec 2026: it floated too high to read).
const EMOTE_Y = IS_SKELD_STYLE ? 1.2 : 3.15;
const EMOTE_SCALE = IS_SKELD_STYLE ? 0.32 : 0.62;

const emojiTexture = (emoji: string) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const context = canvas.getContext("2d")!;
  // No frame behind the emoji (AO, 3 Dec 2026); a soft shadow keeps it legible.
  context.shadowColor = "rgba(0,0,0,0.45)";
  context.shadowBlur = 8;
  context.shadowOffsetY = 2;
  context.font = '72px "Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(emoji, 64, 70);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

const sparkleTexture = () => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 30);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.25, "rgba(220,200,255,0.8)");
  gradient.addColorStop(1, "rgba(180,150,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  // A four-point glint.
  context.fillStyle = "rgba(255,255,255,0.95)";
  context.fillRect(30, 4, 4, 56);
  context.fillRect(4, 30, 56, 4);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
};

export function LoftHuddleEffects({
  agentLookupRef,
}: {
  agentLookupRef: RefObject<Map<string, RenderAgent>>;
}) {
  const parts = useMemo(() => {
    const root = new THREE.Group();
    const beamMaterial = new THREE.MeshBasicMaterial({
      color: "#b9a0ff",
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const packetMaterial = new THREE.MeshBasicMaterial({
      color: "#fff1c9",
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    });
    const beamGeometry = new THREE.CylinderGeometry(0.018, 0.018, 1, 6, 1, true);
    beamGeometry.rotateX(Math.PI / 2); // along +z, length 1
    const packetGeometry = new THREE.SphereGeometry(0.06, 10, 8);
    const beams = Array.from({ length: MAX_BEAMS }, () => {
      const beam = new THREE.Mesh(beamGeometry, beamMaterial);
      const packet = new THREE.Mesh(packetGeometry, packetMaterial);
      beam.visible = packet.visible = false;
      beam.frustumCulled = packet.frustumCulled = false;
      root.add(beam, packet);
      return { beam, packet };
    });
    const emoteMaterials = EMOTES.map(
      (emoji) =>
        new THREE.SpriteMaterial({ map: emojiTexture(emoji), transparent: true, depthWrite: false }),
    );
    const emote = new THREE.Sprite(emoteMaterials[0]);
    emote.scale.set(EMOTE_SCALE, EMOTE_SCALE, 1);
    emote.visible = false;
    emote.renderOrder = 20;
    const sparkleMaterial = new THREE.SpriteMaterial({
      map: sparkleTexture(),
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sparkles = Array.from({ length: SPARKLES }, () => {
      const sprite = new THREE.Sprite(sparkleMaterial);
      sprite.visible = false;
      root.add(sprite);
      return sprite;
    });
    root.add(emote);
    return { root, beams, emote, emoteMaterials, sparkles, beamMaterial };
  }, []);
  const lastSpeaker = useRef<string | null>(null);
  const emoteIndex = useRef(0);
  const turnStarted = useRef(0);
  const from = useMemo(() => new THREE.Vector3(), []);
  const to = useMemo(() => new THREE.Vector3(), []);

  useFrame(({ clock }) => {
    const huddle = getLoftHuddle();
    const { beams, emote, emoteMaterials, sparkles, beamMaterial } = parts;
    const hideAll = () => {
      for (const { beam, packet } of beams) beam.visible = packet.visible = false;
      emote.visible = false;
      for (const sprite of sparkles) sprite.visible = false;
    };
    if (huddle.phase !== "talk") {
      hideAll();
      lastSpeaker.current = null;
      return;
    }
    const lookup = agentLookupRef.current;
    const members = huddle.members
      .map((id) => lookup?.get(id))
      .filter((agent): agent is RenderAgent => Boolean(agent));
    const speaker = members[huddle.speakerIndex % Math.max(1, members.length)];
    if (!speaker || members.length < 2) {
      hideAll();
      return;
    }
    const time = clock.elapsedTime;
    if (lastSpeaker.current !== speaker.id) {
      lastSpeaker.current = speaker.id;
      emoteIndex.current = (emoteIndex.current + 1 + Math.floor(Math.random() * 3)) % EMOTES.length;
      turnStarted.current = time;
    }
    const worldOf = (agent: RenderAgent, target: THREE.Vector3, lift: number) => {
      const [x, , z] = toWorld(agent.x, agent.y);
      return target.set(x, getLoftGroundY(agent.x, agent.y) + lift, z);
    };
    // Beams from the speaker to each listener, a packet running along each.
    worldOf(speaker, from, BEAM_Y);
    let beamIndex = 0;
    // The Skeld: no beams (AO, 3 Dec 2026: the "signal lines" go).
    for (const listener of IS_SKELD_STYLE ? [] : members) {
      if (listener.id === speaker.id || beamIndex >= MAX_BEAMS) continue;
      worldOf(listener, to, BEAM_Y);
      const { beam, packet } = beams[beamIndex];
      const length = from.distanceTo(to);
      beam.position.copy(from).lerp(to, 0.5);
      beam.lookAt(to);
      beam.scale.set(1, 1, length);
      beam.visible = true;
      const t = (time * 0.9 + beamIndex * 0.27) % 1;
      packet.position.copy(from).lerp(to, t);
      packet.visible = true;
      beamIndex += 1;
    }
    for (; beamIndex < MAX_BEAMS; beamIndex += 1) {
      beams[beamIndex].beam.visible = beams[beamIndex].packet.visible = false;
    }
    beamMaterial.opacity = 0.32 + Math.sin(time * 3) * 0.12;
    // The speaker's emote pops in at each turn and bobs.
    const age = time - turnStarted.current;
    const pop = Math.min(1, age * 5);
    emote.material = emoteMaterials[emoteIndex.current];
    worldOf(speaker, emote.position, EMOTE_Y + Math.sin(time * 3.2) * 0.06);
    emote.scale.setScalar(EMOTE_SCALE * (0.6 + 0.4 * pop));
    emote.visible = true;
    // Sparkles circling over the middle of the group.
    let cx = 0;
    let cz = 0;
    let ground = 0;
    for (const member of members) {
      const [x, , z] = toWorld(member.x, member.y);
      cx += x;
      cz += z;
      ground += getLoftGroundY(member.x, member.y);
    }
    cx /= members.length;
    cz /= members.length;
    ground /= members.length;
    sparkles.forEach((sprite, index) => {
      const angle = time * 0.8 + (index / SPARKLES) * Math.PI * 2;
      const radius = 0.5 + 0.15 * Math.sin(time * 1.3 + index);
      sprite.position.set(
        cx + Math.cos(angle) * radius,
        ground + 2.2 + Math.sin(time * 2 + index * 1.7) * 0.25,
        cz + Math.sin(angle) * radius,
      );
      const twinkle = 0.12 + 0.08 * Math.abs(Math.sin(time * 4 + index * 2.1));
      sprite.scale.set(twinkle, twinkle, 1);
      // The Skeld: no sparkles (AO, 3 Dec 2026: less clutter).
      sprite.visible = !IS_SKELD_STYLE;
    });
  });

  return <primitive object={parts.root} />;
}
