"use client";

/* eslint-disable react-hooks/immutability -- three.js objects built once per instance are animated by mutating them in useFrame, the standard react-three-fiber pattern (no React Compiler here). */
import { useFrame } from "@react-three/fiber";
import { useMemo, type RefObject } from "react";
import * as THREE from "three";
import { getLoftGroundY } from "@/features/retro-office/core/loftIsland";
import type { RenderAgent } from "@/features/retro-office/core/types";
import { toWorld } from "@/features/retro-office/core/geometry";
import { getLoftHuddle } from "@/features/retro-office/systems/loftHuddle";

/**
 * Loft chat huddle effects: thin light beams from the speaker to each
 * listener with a little glowing packet running along them, and sparkles
 * circling above the group. (The emoji over the speaker's head is gone, AO
 * 5 Dec 2026: only the symbol beside the name and the chat bubble show.)
 * Everything is made once and only moved / shown each frame.
 */

const MAX_BEAMS = 4;
const SPARKLES = 5;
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
    return { root, beams, sparkles, beamMaterial };
  }, []);

  useFrame(({ clock }) => {
    const huddle = getLoftHuddle();
    const { beams, sparkles, beamMaterial } = parts;
    const hideAll = () => {
      for (const { beam, packet } of beams) beam.visible = packet.visible = false;
      for (const sprite of sparkles) sprite.visible = false;
    };
    if (huddle.phase !== "talk") {
      hideAll();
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
    // The Skeld: no beams between speaker and listeners (AO, 3 Dec 2026).
    for (let beamIndex = 0; beamIndex < MAX_BEAMS; beamIndex += 1) {
      beams[beamIndex].beam.visible = beams[beamIndex].packet.visible = false;
    }
    beamMaterial.opacity = 0.32 + Math.sin(time * 3) * 0.12;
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
      sprite.visible = false;
    });
  });

  return <primitive object={parts.root} />;
}
