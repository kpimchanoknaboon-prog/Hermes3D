"use client";

import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useMemo, type RefObject } from "react";
import * as THREE from "three";
import { toWorld } from "@/features/retro-office/core/geometry";
import { SKY_PLACES, SKY_SERVER_CORE } from "@/features/retro-office/core/skyPlaces";
import {
  SKY_DESK_OFFSET,
  SKY_DESK_SEATS,
  SKY_DESK_YAW,
  SKY_SIZE,
} from "@/features/retro-office/core/skyStation";
import type { RenderAgent } from "@/features/retro-office/core/types";
import { focusLoftPlace } from "@/features/retro-office/systems/loftCamera";
import { glowTexture, runeTexture } from "@/features/retro-office/objects/skyDeskMagic";

/**
 * Sky Station equipment, live (AO, 3 Dec 2026): each piece of magical
 * equipment (modelled in sky-station.glb) glows softly, and wakes up with a
 * turning rune circle and rising sparkles while an agent is using it. The
 * server's link crystal shoots a beam up to the big crystal on the tower.
 * Clicking a piece (or a desk) eases the camera onto it and opens its card
 * (skyPlaceCard). No lights are added: sprites and additive planes only.
 */

type World = [number, number];

export type SkyClickPlace = {
  id: string;
  name: string;
  emoji: string;
  use: string;
  at: World;
  groundY: () => number;
  /** Height of the camera target above the ground. */
  height: number;
  hitRadius: number;
  hitHeight: number;
  color: string;
  /** interactionTarget values that count as using it ("desk" for desks). */
  targets: string[];
  /** Desks: the chair (world) an agent sits at. */
  seat?: World;
};

const PLACE_COLORS: Record<string, string> = {
  comms: "#ff9ad8",
  gym: "#b89bff",
  qa: "#8fe8ff",
  vault: "#ffd27a",
  server: "#7fdcff",
  standup: "#ffe9a8",
};

export const SKY_CLICK_PLACES: SkyClickPlace[] = [
  ...SKY_PLACES.map(
    (place): SkyClickPlace => ({
      id: place.id,
      name: place.name,
      emoji: place.emoji,
      use: place.use,
      at: place.at,
      groundY: () => place.groundY,
      height: place.height,
      hitRadius: place.radius,
      hitHeight: place.id === "gym" || place.id === "standup" ? 0.14 : place.height,
      color: PLACE_COLORS[place.id] ?? "#ffffff",
      targets: place.targets,
    }),
  ),
  ...SKY_DESK_SEATS.map((seat, index): SkyClickPlace => {
    const yaw = SKY_DESK_YAW[index] ?? 0;
    const at: World = [
      seat[0] + Math.sin(yaw) * SKY_DESK_OFFSET,
      seat[1] + Math.cos(yaw) * SKY_DESK_OFFSET,
    ];
    return {
      id: `desk_${index}`,
      name: `โต๊ะเวทมนตร์ ${index + 1}`,
      emoji: "🔮",
      use: "รับงาน / พิมพ์ตอบ",
      at,
      // The work island's top (the chairs stand at about -0.25 in Blender).
      groundY: () => -0.28,
      height: 0.8 * SKY_SIZE,
      hitRadius: 0.6 * SKY_SIZE,
      hitHeight: 1.0 * SKY_SIZE,
      color: "#ff8fd8",
      targets: ["desk"],
      seat,
    };
  }),
];

export const findSkyClickPlace = (id: string) =>
  SKY_CLICK_PLACES.find((place) => place.id === id) ?? null;

const worldOf = (x: number, y: number): World => {
  const [wx, , wz] = toWorld(x, y);
  return [wx, wz];
};

/** Who is at a place now, and who is on the way there. */
export function skyPlaceUsers(place: SkyClickPlace, agents: Iterable<RenderAgent>) {
  const using: RenderAgent[] = [];
  const coming: RenderAgent[] = [];
  for (const agent of agents) {
    if ("role" in agent && agent.role === "janitor") continue;
    const here = worldOf(agent.x, agent.y);
    if (place.seat) {
      const atSeat = Math.hypot(here[0] - place.seat[0], here[1] - place.seat[1]) < 0.7;
      if (atSeat && agent.state === "sitting") {
        using.push(agent);
        continue;
      }
      const goal = worldOf(agent.targetX, agent.targetY);
      if (
        agent.interactionTarget === "desk" &&
        Math.hypot(goal[0] - place.seat[0], goal[1] - place.seat[1]) < 0.6
      ) {
        coming.push(agent);
      }
      continue;
    }
    if (!agent.interactionTarget || !place.targets.includes(agent.interactionTarget)) continue;
    const goal = worldOf(agent.targetX, agent.targetY);
    if (Math.hypot(goal[0] - place.at[0], goal[1] - place.at[1]) > place.hitRadius + 1.1) continue;
    const arrived = Math.hypot(here[0] - goal[0], here[1] - goal[1]) < 0.35;
    (arrived ? using : coming).push(agent);
  }
  return { using, coming };
}

const SPARKLES = 6;
/** The Skeld shows none of the Sky Station place effects. */
const SHOW_SKY_MAGIC = false;

type PlaceFx = {
  place: SkyClickPlace;
  group: THREE.Group;
  halo: THREE.Sprite;
  haloMaterial: THREE.SpriteMaterial;
  rune: THREE.Mesh;
  runeMaterial: THREE.MeshBasicMaterial;
  sparkles: THREE.Sprite[];
  sparkleMaterial: THREE.SpriteMaterial;
  level: number;
  idle: number;
};

export function SkyPlaceMagic({
  agentLookupRef,
}: {
  agentLookupRef: RefObject<Map<string, RenderAgent>>;
}) {
  const { root, effects, links } = useMemo(() => {
    const root = new THREE.Group();
    const glow = glowTexture();
    const runes = runeTexture();
    const effects: PlaceFx[] = SKY_CLICK_PLACES.filter((place) => !place.seat).map((place) => {
      const color = new THREE.Color(place.color);
      const group = new THREE.Group();
      group.position.set(place.at[0], place.groundY(), place.at[1]);
      const haloMaterial = new THREE.SpriteMaterial({
        map: glow,
        color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const halo = new THREE.Sprite(haloMaterial);
      halo.position.y = Math.max(0.25, place.height * 0.6);
      halo.scale.setScalar(Math.max(0.9, place.hitRadius * 2.4));
      group.add(halo);
      const runeMaterial = new THREE.MeshBasicMaterial({
        map: runes,
        color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const size = place.hitRadius * 2.4;
      const rune = new THREE.Mesh(new THREE.PlaneGeometry(size, size), runeMaterial);
      rune.rotation.x = -Math.PI / 2;
      rune.position.y = 0.06;
      rune.renderOrder = 3;
      group.add(rune);
      const sparkleMaterial = new THREE.SpriteMaterial({
        map: glow,
        color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const sparkles = Array.from({ length: SPARKLES }, () => {
        const sprite = new THREE.Sprite(sparkleMaterial);
        sprite.scale.setScalar(0.1);
        group.add(sprite);
        return sprite;
      });
      root.add(group);
      // The rune ring and the star dais glow a little even when nobody is there.
      // The Skeld: nothing glows while a place is unused; the faint idle
      // glows read as big X marks over the map (AO, 6 Dec 2026).
      const idle = 0;
      return { place, group, halo, haloMaterial, rune, runeMaterial, sparkles, sparkleMaterial, level: 0, idle };
    });
    // Beam from the server's link crystal up to the big crystal on the tower.
    const link = SKY_PLACES.find((place) => place.id === "server")!;
    const from = new THREE.Vector3(link.at[0], link.groundY + 1.1 * SKY_SIZE, link.at[1]);
    const to = new THREE.Vector3(...SKY_SERVER_CORE);
    const length = from.distanceTo(to);
    const beamMaterial = new THREE.MeshBasicMaterial({
      color: "#9fe9ff",
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, length, 8, 1, true), beamMaterial);
    beam.position.copy(from).add(to).multiplyScalar(0.5);
    beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
    root.add(beam);
    const coreHaloMaterial = new THREE.SpriteMaterial({
      map: glow,
      color: "#7fdcff",
      transparent: true,
      opacity: 0.25,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const coreHalo = new THREE.Sprite(coreHaloMaterial);
    coreHalo.position.copy(to);
    coreHalo.scale.setScalar(1.8 * SKY_SIZE);
    root.add(coreHalo);
    return { root, effects, links: [{ beam, beamMaterial, coreHaloMaterial }] };
  }, []);

  useFrame(({ clock }, delta) => {
    const agents = agentLookupRef.current;
    const time = clock.elapsedTime;
    const list = agents ? [...agents.values()] : [];
    let serverLevel = 0;
    effects.forEach((fx, index) => {
      const busy = list.length > 0 && skyPlaceUsers(fx.place, list).using.length > 0;
      fx.level += ((busy ? 1 : 0) - fx.level) * Math.min(1, delta * 2.5);
      if (fx.place.id === "server") serverLevel = fx.level;
      const level = fx.level;
      const phase = time + index * 1.3;
      const pulse = 0.75 + 0.25 * Math.sin(phase * 2.2);
      fx.haloMaterial.opacity = (fx.idle * 0.6 + 0.5 * level) * pulse;
      fx.runeMaterial.opacity = Math.max(fx.place.id === "gym" ? fx.idle : 0, 0.7 * level) * pulse;
      fx.rune.rotation.z = phase * 0.4;
      fx.sparkleMaterial.opacity = 0.9 * level;
      const sparklesOn = level > 0.02;
      fx.sparkles.forEach((sprite, k) => {
        sprite.visible = sparklesOn;
        if (!sparklesOn) return;
        const cycle = (time * 0.35 + k / SPARKLES) % 1;
        const angle = k * 2.4 + time * 1.1;
        const radius = fx.place.hitRadius * (0.6 + 0.5 * cycle);
        sprite.position.set(
          Math.cos(angle) * radius,
          0.1 + cycle * (fx.place.height + 0.5),
          Math.sin(angle) * radius,
        );
        sprite.scale.setScalar(0.05 + 0.1 * Math.sin(Math.PI * cycle));
      });
    });
    const pulse = 0.7 + 0.3 * Math.sin(time * 5);
    links.forEach((link) => {
      link.beamMaterial.opacity = 0.75 * serverLevel * pulse;
      link.beam.visible = serverLevel > 0.02;
      link.coreHaloMaterial.opacity =
        (0.2 + 0.4 * serverLevel) * (0.8 + 0.2 * Math.sin(time * 1.7));
    });
  });

  const onPick = (place: SkyClickPlace) => (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    focusLoftPlace(place.id, [place.at[0], place.groundY() + place.height * 0.6, place.at[1]]);
  };

  return (
    <group>
      {/* The glows, runes, sparkles and server beam are Sky Station magic
          left over in the Skeld (faint X marks, a floating light in
          Electrical; AO, 6 Dec 2026). Only the click targets stay. */}
      {SHOW_SKY_MAGIC ? <primitive object={root} /> : null}
      {SKY_CLICK_PLACES.map((place) => (
        <mesh
          key={place.id}
          position={[place.at[0], place.groundY() + place.hitHeight / 2, place.at[1]]}
          onClick={onPick(place)}
          onPointerOver={() => {
            document.body.style.cursor = "pointer";
          }}
          onPointerOut={() => {
            document.body.style.cursor = "";
          }}
        >
          <cylinderGeometry args={[place.hitRadius, place.hitRadius, place.hitHeight, 16]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
        </mesh>
      ))}
      {/* The server's big crystal on the tower can be clicked too. */}
      <mesh
        position={SKY_SERVER_CORE}
        onClick={onPick(findSkyClickPlace("server")!)}
        onPointerOver={() => {
          document.body.style.cursor = "pointer";
        }}
        onPointerOut={() => {
          document.body.style.cursor = "";
        }}
      >
        <sphereGeometry args={[0.8 * SKY_SIZE, 12, 8]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} colorWrite={false} />
      </mesh>
    </group>
  );
}
