"use client";

import { Billboard, useGLTF } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, type MutableRefObject } from "react";
import * as THREE from "three";
import { SKY_DRACO_PATH } from "@/features/retro-office/core/skyStation";
import {
  useOfficeHeartAt,
  useOfficeNotice,
  useOfficeTodos,
} from "@/features/retro-office/state/officeSignals";
import { withAssetVersion } from "../core/assetVersion";

/**
 * One small symbol beside an agent's name (AO, 5 Dec 2026), in place of the
 * bouncing "..." box and the emoji badge. It pops up for SHOW_S when the
 * agent's state changes, then goes; never more than one at a time.
 *
 *   anger   it hit an error
 *   talk    it starts talking (bumped into someone, or its turn in a huddle)
 *   think   it starts working
 *   done    it finished (working -> idle)
 *
 * It sits to the right of the name, or to the left while the task card is
 * up on the right, and stays away while the reply bubble, a warning box or
 * hearts are showing. It goes the moment the agent starts walking.
 *
 * Models (Sketchfab, CC-BY-4.0), cut down and packed by
 * blender/symbols_build.py into public/office-assets/symbols/symbols.glb:
 *   "Typing Bubble (3D Icon)" by Alexander (pravdin)
 *   "Cloudsculpt2" by curiositysphere
 *   "thumb-up.fbx" by vijay verma (realvjy)
 *   "heart symbol 3d" by Victor.Alfonso.Ibarra.Ortega
 * The anger mark is built here (AngerMark), no file.
 */

export const SYMBOLS_URL = withAssetVersion("/office-assets/symbols/symbols.glb");

export type AgentSymbolCue = {
  /** Nothing may show (away, huddle wait, its reply is up, bubbles off). */
  hidden: boolean;
  /** It is walking: whatever was up goes at once, nothing new comes up. */
  walking: boolean;
  error: boolean;
  talking: boolean;
  working: boolean;
};

export const emptySymbolCue = (): AgentSymbolCue => ({
  hidden: true,
  walking: false,
  error: false,
  talking: false,
  working: false,
});

type Mode = "anger" | "talk" | "think" | "done";

/** How long a symbol stays up after the change that raised it (seconds). */
const SHOW_S = 3;
const HEART_MS = 2300;
const INK = "#101216";
const OUTLINE_SCALE = 1.1;
const ORDER = 99970;
/** Space between the name and the symbol (agent-local units). */
const GAP = 0.035;

/** Size (largest side, agent-local units) per symbol. */
const SIZE: Record<Mode, number> = {
  anger: 0.12,
  talk: 0.11,
  think: 0.11,
  done: 0.1,
};

const overlay = { depthTest: false, depthWrite: false, toneMapped: false } as const;

// --- anger mark -----------------------------------------------------------

/**
 * One stroke of the anger mark: a slice of a thick ring, its curve bulging
 * towards the middle of the mark. Built about the stroke's own tip (the
 * point of the curve nearest the middle), extruded and bevelled. `grow`
 * widens it all round, for the ink rim behind it.
 */
const ANGER_RING = 0.3;
const ANGER_BAND = 0.15;
const ANGER_SPAN = 1.05;
const ANGER_DEPTH = 0.1;
const ANGER_INK = 0.045;
const angerStroke = (grow: number) => {
  const outer = ANGER_RING + ANGER_BAND / 2 + grow;
  const inner = ANGER_RING - ANGER_BAND / 2 - grow;
  const span = ANGER_SPAN + (grow * 2) / ANGER_RING;
  // The ring's centre at (+ANGER_RING, 0): its curve faces -x, the tip at 0.
  const shape = new THREE.Shape();
  shape.absarc(ANGER_RING, 0, outer, Math.PI - span / 2, Math.PI + span / 2, false);
  shape.absarc(ANGER_RING, 0, inner, Math.PI + span / 2, Math.PI - span / 2, true);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: ANGER_DEPTH + grow,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.022,
    bevelSegments: 3,
    curveSegments: 18,
  });
  geometry.translate(0, 0, -(ANGER_DEPTH + grow) / 2 - (grow > 0 ? 0.02 : 0));
  geometry.computeVertexNormals();
  return geometry;
};

/** Where the three strokes stand: round the middle, tips pointing in. */
const ANGER_STROKES = [150, 30, 270].map((degrees) => {
  const angle = (degrees * Math.PI) / 180;
  const reach = 0.3;
  return {
    position: [Math.cos(angle) * reach, Math.sin(angle) * reach, 0] as [number, number, number],
    // The stroke's curve faces -x; turn it to face the middle.
    rotation: angle,
  };
});

let angerShapes: { fill: THREE.ExtrudeGeometry; ink: THREE.ExtrudeGeometry } | null = null;
const getAngerShapes = () => (angerShapes ??= { fill: angerStroke(0), ink: angerStroke(ANGER_INK) });

/**
 * The anger mark (AO, 5 Dec 2026), in 3D like the other symbols: three
 * thick red strokes, curves to the middle, each with its ink rim. Made here
 * from shapes, so it needs no picture. About 1 across, like the packed ones.
 */
function AngerMark() {
  const { fill, ink } = useMemo(() => getAngerShapes(), []);
  return (
    <group scale={0.95}>
      {ANGER_STROKES.map((stroke, index) => (
        <group key={index} position={stroke.position} rotation={[0, 0, stroke.rotation]}>
          <mesh geometry={ink} renderOrder={ORDER}>
            <meshBasicMaterial color={INK} {...overlay} />
          </mesh>
          <mesh geometry={fill} renderOrder={ORDER + 1}>
            <meshToonMaterial color="#e3261c" {...overlay} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

type SymbolNodes = Record<string, THREE.Object3D>;

/** The meshes of one packed symbol (one per material). */
const partsOf = (root: THREE.Object3D | undefined) => {
  const meshes: THREE.Mesh[] = [];
  root?.traverse((child) => {
    if ((child as THREE.Mesh).isMesh) meshes.push(child as THREE.Mesh);
  });
  return meshes;
};

const materialName = (material: THREE.Material | THREE.Material[]) =>
  (Array.isArray(material) ? material[0] : material)?.name ?? "";

/**
 * A packed symbol drawn flat-toon in the given colours, with an ink rim
 * behind it (a scaled back-face hull) like the crewmates' outlines.
 */
function Inked({ root, tint }: { root: THREE.Object3D | undefined; tint: (material: string) => string }) {
  const parts = useMemo(() => partsOf(root), [root]);
  return (
    <>
      {parts.map((part, index) => (
        <mesh key={`rim${index}`} geometry={part.geometry} scale={OUTLINE_SCALE} renderOrder={ORDER}>
          <meshBasicMaterial color={INK} side={THREE.BackSide} {...overlay} />
        </mesh>
      ))}
      {parts.map((part, index) => (
        <mesh key={index} geometry={part.geometry} renderOrder={ORDER + 1}>
          <meshToonMaterial color={tint(materialName(part.material))} {...overlay} />
        </mesh>
      ))}
    </>
  );
}

const bubbleTint = (material: string) => (material.startsWith("dots") ? INK : "#ffffff");

export function AgentSymbol({
  agentId,
  colour,
  y,
  nameHalfWidth,
  cueRef,
}: {
  agentId: string;
  /** The agent's own colour (the thumb's sleeve). */
  colour: string;
  /** Height above the feet of the name label's middle. */
  y: number;
  /** Half the name label's width, to stand beside it. */
  nameHalfWidth: number;
  /** Written each frame by the agent: what it is up to right now. */
  cueRef: MutableRefObject<AgentSymbolCue>;
}) {
  const { nodes } = useGLTF(SYMBOLS_URL, SKY_DRACO_PATH) as unknown as { nodes: SymbolNodes };
  const notice = useOfficeNotice(agentId);
  const heartAt = useOfficeHeartAt(agentId);
  const todos = useOfficeTodos(agentId);
  const side = todos && todos.length > 0 ? -1 : 1;

  const groups = useRef<Partial<Record<Mode, THREE.Group | null>>>({});
  const holder = useRef<THREE.Group>(null);
  /** The cue as last seen, to spot changes. */
  const last = useRef<AgentSymbolCue | null>(null);
  /** The symbol raised by the latest change, and until when. */
  const raised = useRef<{ mode: Mode; at: number; until: number } | null>(null);
  const shown = useRef<Mode | null>(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const cue = cueRef.current;
    const before = last.current;
    if (before) {
      // Rising edges raise a symbol; the most pressing wins.
      const next: Mode | null =
        cue.error && !before.error
          ? "anger"
          : cue.talking && !before.talking
            ? "talk"
            : cue.working && !before.working
              ? "think"
              : !cue.working && before.working && !cue.error
                ? "done"
                : null;
      if (next) raised.current = { mode: next, at: t, until: t + SHOW_S };
    }
    last.current = { ...cue };
    if (cue.walking) raised.current = null;
    if (raised.current && t > raised.current.until) raised.current = null;

    const blocked = cue.hidden || Boolean(notice?.text) || Date.now() - heartAt < HEART_MS;
    // From the console, to look at them: globalThis.__skeldSymbolTest =
    // "talk" | "think" | "done" | "anger" pins one on every agent.
    const pinned = (globalThis as { __skeldSymbolTest?: Mode }).__skeldSymbolTest;
    const mode: Mode | null = pinned && pinned in SIZE ? pinned : blocked ? null : raised.current?.mode ?? null;
    if (mode !== shown.current) {
      shown.current = mode;
      for (const [name, group] of Object.entries(groups.current)) {
        if (group) group.visible = name === mode;
      }
    }
    const root = holder.current;
    if (!root) return;
    root.visible = mode !== null;
    if (!mode) return;
    // Pop in with a small overshoot, shrink away at the end; anger throbs.
    const at = pinned ? 0 : raised.current?.at ?? 0;
    const until = pinned ? Infinity : raised.current?.until ?? 0;
    const age = Math.min(1, (t - at) / 0.25);
    const pop = age < 1 ? 1 + Math.sin(age * Math.PI) * 0.25 - (1 - age) * 0.6 : 1;
    const fade = Math.min(1, Math.max(0, (until - t) / 0.2));
    const throb = mode === "anger" ? 1 + Math.abs(Math.sin(t * 5)) * 0.12 : 1;
    const size = SIZE[mode];
    root.scale.setScalar(size * Math.max(0.01, pop * fade) * throb);
    root.position.set(side * (nameHalfWidth + GAP + size / 2), Math.sin(t * 2.4) * 0.01, 0);
    root.rotation.z = mode === "talk" ? Math.sin(t * 9) * 0.05 : 0;
  });

  // The Billboard stands at the name's height (straight up in the world,
  // like the label); beside it in screen space inside.
  return (
    <Billboard position={[0, y, 0]}>
      <group ref={holder} visible={false}>
        <group ref={(g) => void (groups.current.anger = g)} visible={false}>
          <AngerMark />
        </group>
        <group ref={(g) => void (groups.current.talk = g)} visible={false}>
          <Inked root={nodes.sym_typing} tint={bubbleTint} />
        </group>
        <group ref={(g) => void (groups.current.think = g)} visible={false}>
          <Inked root={nodes.sym_cloud} tint={() => "#ffffff"} />
        </group>
        <group ref={(g) => void (groups.current.done = g)} visible={false}>
          <Inked
            root={nodes.sym_thumb}
            tint={(material) => (material.includes("Red") ? colour : material.includes("Silver") ? "#f2f2f2" : "#ffd23f")}
          />
        </group>
      </group>
    </Billboard>
  );
}

/** The 3D heart, for the "good bot" hearts. */
export function useSymbolHeart() {
  const { nodes } = useGLTF(SYMBOLS_URL, SKY_DRACO_PATH) as unknown as { nodes: SymbolNodes };
  const heart = nodes.sym_heart as THREE.Mesh | undefined;
  return heart?.isMesh ? heart.geometry : null;
}
