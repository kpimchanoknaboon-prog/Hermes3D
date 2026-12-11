"use client";

/* eslint-disable react-hooks/immutability -- three.js objects built once per instance are animated by mutating them in useFrame, the standard react-three-fiber pattern (no React Compiler here). */
import { SKY_DRACO_PATH } from "@/features/retro-office/core/skyStation";
import { useAnimations, useGLTF } from "@react-three/drei";
import { useFrame, useLoader } from "@react-three/fiber";
import { use, useEffect, useMemo, useRef, useState } from "react";
import {
  WARDROBE_FILE,
  checkWardrobe,
  useAgentHat,
  useAgentOutfit,
} from "@/features/retro-office/state/agentHats";
import * as THREE from "three";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { withAssetVersion } from "../core/assetVersion";

/**
 * Optional GLB bodies for specific agents, matched by display name
 * (lower-cased). The agent group still handles position, facing, bounce,
 * nameplate and speech; this only swaps the voxel body for a model.
 * Models: Sketchfab, CC-BY-4.0 (authors are kept in each file's asset.extras).
 */
export type AgentGlbBodySpec = {
  file: string;
  /** Model height in agent-local units (the voxel body is ~0.6). */
  height: number;
  rotX?: number;
  rotY?: number;
  /** Extra clips (AnimationClip JSON array) retargeted onto this rig. */
  clips?: string;
  /** Walk-speed multiplier over a regular agent (minions hurry). */
  speedMultiplier?: number;
  /**
   * Ground speed (agent-local units per second) at which the walk clip's feet
   * don't slide at timeScale 1. The clip is sped up / slowed to match motion.
   */
  strideSpeed?: number;
  /** Joins the minion dance parties (needs a "dance" clip). */
  partyDancer?: boolean;
  /** How this rig blinks and moves its mouth (see buildFaceRig). */
  face?: "kevin-meshes" | "stuart-bones" | "jerry-bones";
  /** Colour for the material named "crew_body" (Skeld crewmates). */
  tint?: string;
  /** The Skeld: whose hat to show (the agent's name). */
  hatOwner?: string;
  /** Size and place the model in this clip's first pose, not its rest pose. */
  fitClip?: string;
  /** Raised this much (agent-local units) while seated, to sit on the seat, not in it. */
  seatLift?: number;
};

const CHARACTER_BASE = "/office-assets/models/characters/";

/**
 * The Skeld style (AO, 3 Dec 2026): every agent is a crewmate, "Among US
 * [Red]" by YourBoy (Sketchfab, CC-BY-4.0) rigged with idle/walk/sit. The
 * suit colour is the agent's team colour (else from its name).
 */
const CREWMATE_COLOURS = [
  "#c51111", "#132ed1", "#117f2d", "#ed54ba", "#ef7d0d", "#f5f557",
  "#3f474e", "#d6e0f0", "#6b2fbb", "#71491e", "#38fedc", "#50ef39",
];
/** The regular team gets set colours, all different; anyone else by name hash. */
// Same colours as each bot in Telegram (AO, 3 Dec 2026).
const CREWMATE_TEAM_COLOURS: Record<string, string> = {
  lead: "#ef7d0d",
  pixel: "#ed54ba",
  memo: "#4aa8f0",
  "รับงาน": "#5b2a9e",
  admin: "#5b2a9e",
  // dev (was ช่างซ่อม, green): red since 3 Dec 2026.
  "ช่างซ่อม": "#d83a34",
  dev: "#d83a34",
};
/** The agent's own colour (team colour, else a stable one from the name). */
export const agentTeamColour = (name: string | null | undefined): string => {
  const key = (name ?? "").trim().toLowerCase();
  if (CREWMATE_TEAM_COLOURS[key]) return CREWMATE_TEAM_COLOURS[key];
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.codePointAt(0)!) >>> 0;
  return CREWMATE_COLOURS[hash % CREWMATE_COLOURS.length];
};
const crewmateSpecs = new Map<string, AgentGlbBodySpec>();
const crewmateSpec = (name: string): AgentGlbBodySpec => {
  let spec = crewmateSpecs.get(name);
  if (!spec) {
    spec = {
      // "Among US [Red]" by YourBoy (CC-BY-4.0), greyed, rigged and given
      // idle/walk/sit in blender/crewmate2_build.py; it faces +z already.
      file: "crewmate2.glb",
      // 0.4 (was 0.5): AO found them too big beside the furniture (3 Dec 2026).
      height: 0.4,
      rotY: 0,
      strideSpeed: 0.35,
      tint: agentTeamColour(name),
      hatOwner: name,
      // Its rest pose is not its standing pose.
      fitClip: "idle",
      // The sit clip puts the crewmate on a seat 0.175 world high at full size;
      // drawn at 3/4 size (agents.tsx) it would sink 4 cm into the chairs.
      seatLift: 0.033,
    };
    crewmateSpecs.set(name, spec);
  }
  return spec;
};

/** The roaming Luffy (core/luffy.ts): Mixamo-rigged, faces +z, clips idle/walk/sit/dance. */
const LUFFY_SPEC: AgentGlbBodySpec = {
  file: "luffy.glb",
  // A little taller than the crewmates (0.4): he is a person, they are beans.
  height: 0.46,
  rotY: 0,
  // Mixamo "Walking" covers ~1.4 m/s at 1.7 m tall.
  strideSpeed: 0.38,
  fitClip: "idle",
  // The sit clip is for a chair; lift him to the bench top.
  seatLift: 0.06,
};

export const resolveAgentGlbBody = (
  name: string | null | undefined,
): AgentGlbBodySpec | null => {
  const key = (name ?? "").trim().toLowerCase();
  if (key === "luffy") return LUFFY_SPEC;
  return crewmateSpec(key);
};

/**
 * A worn extra in the crewmate model: a hat ("hat_<id>", or a mesh under it)
 * or an outfit ("outfit_<id>").
 */
const wornOf = (object: THREE.Object3D): { kind: "hat" | "outfit"; id: string } | null => {
  // The parent first: a hat or outfit with several materials is a group
  // "hat_p5" of meshes "hat_p5_1", "hat_p5_2"...
  for (const node of [object.parent, object]) {
    if (node?.name.startsWith("hat_")) return { kind: "hat", id: node.name.slice(4) };
    if (node?.name.startsWith("outfit_")) return { kind: "outfit", id: node.name.slice(7) };
  }
  return null;
};
const isWorn = (object: THREE.Object3D) => wornOf(object) !== null;

export function AgentGlbBody({
  spec,
  getState,
  speaking = false,
  hasError = false,
  getWorking,
}: {
  spec: AgentGlbBodySpec;
  getState: () => string | undefined;
  speaking?: boolean;
  hasError?: boolean;
  /** True while the agent works at a place: a small busy bounce and nod. */
  getWorking?: () => boolean;
}) {
  // The crewmate with the bought pack's hats and outfits, where this server
  // has that model (it is kept out of the repository).
  const wardrobe = use(checkWardrobe());
  const file = spec.file === "crewmate2.glb" && wardrobe ? WARDROBE_FILE : spec.file;
  // Local Draco decoder (public/draco/), not drei's default CDN copy.
  const gltf = useGLTF(withAssetVersion(CHARACTER_BASE + file), SKY_DRACO_PATH);
  const { model, fitted, baseY } = useMemo(() => {
    const model = cloneSkinned(gltf.scene);
    model.traverse((child) => {
      if ((child as THREE.Mesh).isMesh) {
        const mesh = child as THREE.Mesh;
        mesh.castShadow = true;
        mesh.frustumCulled = false;
        const material = mesh.material as THREE.MeshStandardMaterial;
        if (spec.tint && material?.name === "crew_body") {
          const tinted = material.clone();
          tinted.color.set(spec.tint);
          mesh.material = tinted;
        }
      }
    });
    const rotator = new THREE.Group();
    rotator.rotation.set(spec.rotX ?? 0, spec.rotY ?? 0, 0);
    rotator.add(model);
    const fitted = new THREE.Group();
    fitted.add(rotator);
    const fitClip = spec.fitClip
      ? gltf.animations.find((clip) => clip.name === spec.fitClip)
      : undefined;
    const fitMixer = fitClip ? new THREE.AnimationMixer(model) : null;
    if (fitMixer && fitClip) {
      fitMixer.clipAction(fitClip).play();
      fitMixer.update(0);
    }
    fitted.updateMatrixWorld(true);
    model.traverse((child) => {
      if ((child as THREE.SkinnedMesh).isSkinnedMesh) (child as THREE.SkinnedMesh).skeleton.update();
    });
    // Fit to the crewmate alone: the hats and outfits are hidden extras.
    const box = new THREE.Box3();
    model.traverse((child) => {
      if ((child as THREE.Mesh).isMesh && !isWorn(child)) box.union(new THREE.Box3().setFromObject(child, true));
    });
    if (fitMixer) {
      fitMixer.stopAllAction();
      fitMixer.uncacheRoot(model);
    }
    if (!box.isEmpty()) {
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const k = spec.height / Math.max(size.y, 1e-6);
      fitted.scale.setScalar(k);
      fitted.position.set(-center.x * k, -box.min.y * k, -center.z * k);
    }
    return { model, fitted, baseY: fitted.position.y };
  }, [gltf.animations, gltf.scene, spec]);
  // The tinted body material is this agent's own copy: free it when the
  // model is rebuilt or the agent leaves (it leaked before, 9 Dec 2026).
  useEffect(
    () => () => {
      model.traverse((child) => {
        const material = (child as THREE.Mesh).isMesh
          ? ((child as THREE.Mesh).material as THREE.MeshStandardMaterial)
          : null;
        if (spec.tint && material?.name === "crew_body") material.dispose();
      });
    },
    [model, spec.tint],
  );
  const hat = useAgentHat(spec.hatOwner);
  const outfit = useAgentOutfit(spec.hatOwner);
  useEffect(() => {
    model.traverse((child) => {
      const worn = wornOf(child);
      if (worn && (child as THREE.Mesh).isMesh) child.visible = worn.id === (worn.kind === "hat" ? hat : outfit);
    });
  }, [model, hat, outfit]);
  const extraClipsJson = useLoader(
    THREE.FileLoader,
    spec.clips ? withAssetVersion(CHARACTER_BASE + spec.clips) : CHARACTER_BASE + "none.json",
  ) as string;
  const clips = useMemo(() => {
    if (!spec.clips) return gltf.animations;
    const parsed = (JSON.parse(extraClipsJson) as Parameters<typeof THREE.AnimationClip.parse>[0][]).map((json) =>
      THREE.AnimationClip.parse(json),
    );
    return [...gltf.animations, ...parsed];
  }, [extraClipsJson, gltf.animations, spec.clips]);
  const { actions, names } = useAnimations(clips, model);
  const currentClip = useRef<string | null>(null);
  // Per-instance variety so several copies of a rig never move in lockstep.
  const [variety] = useState(() => 0.9 + Math.random() * 0.2);
  const lastWorldPos = useRef<THREE.Vector3 | null>(null);
  const smoothedSpeed = useRef(0);
  const tmpPos = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, delta) => {
    if (names.length === 0) return;
    // Ground speed of this body (world units / s), smoothed.
    fitted.getWorldPosition(tmpPos);
    if (lastWorldPos.current && delta > 0) {
      const dx = tmpPos.x - lastWorldPos.current.x;
      const dz = tmpPos.z - lastWorldPos.current.z;
      const instant = Math.hypot(dx, dz) / delta;
      smoothedSpeed.current += (instant - smoothedSpeed.current) * Math.min(1, delta * 6);
    } else {
      lastWorldPos.current = new THREE.Vector3();
    }
    lastWorldPos.current.copy(tmpPos);
    const playing = currentClip.current ? actions[currentClip.current] : null;
    if (playing) {
      if (spec.strideSpeed && currentClip.current?.toLowerCase() === "walk") {
        // Match leg cadence to actual motion so the feet don't skate.
        const stride = spec.strideSpeed;
        playing.timeScale = THREE.MathUtils.clamp(
          (smoothedSpeed.current / stride) * variety,
          0.6,
          3,
        );
      } else {
        playing.timeScale = variety;
      }
    }
    const state = getState();
    const stateClip =
      state === "walking" ? "walk" :
      state === "sitting" ? "sit" :
      state === "dancing" ? "dance" :
      speaking ? "talk" :
      hasError ? "scratch" : null;
    const findClip = (name: string | null) =>
      names.find((candidate) => candidate.toLowerCase() === name);
    const wanted = findClip(stateClip) ?? findClip("idle") ?? names[0];
    if (wanted === currentClip.current) return;
    const next = actions[wanted];
    if (!next) return;
    if (currentClip.current) actions[currentClip.current]?.fadeOut(0.2);
    if (wanted.toLowerCase() === "sit") {
      // Sit down once and stay seated.
      next.setLoop(THREE.LoopOnce, 1);
      next.clampWhenFinished = true;
    }
    next.reset().fadeIn(0.2).play();
    if (wanted.toLowerCase() !== "sit") {
      // Start looping clips at a random point so agents stay out of sync.
      next.time = Math.random() * next.getClip().duration;
    }
    currentClip.current = wanted;
  });

  // Work bounce (Skeld): a little hop and nod while busy at a place.
  const workAmount = useRef(0);
  const seatAmount = useRef(0);
  const consoleLean = useRef(0);
  const thinkTilt = useRef(0);
  useFrame(({ clock }, delta) => {
    if (!getWorking && !spec.seatLift) return;
    const target = getWorking?.() ? 1 : 0;
    workAmount.current += (target - workAmount.current) * Math.min(1, delta * 5);
    const seated = currentClip.current?.toLowerCase() === "sit" ? 1 : 0;
    seatAmount.current += (seated - seatAmount.current) * Math.min(1, delta * 6);
    const amount = workAmount.current;
    const t = clock.elapsedTime * variety;
    fitted.position.y =
      baseY +
      (spec.seatLift ?? 0) * seatAmount.current +
      Math.abs(Math.sin(t * 4.2)) * 0.022 * amount * spec.height;
    // At a console (standing work): lean in to the screen, as if pressing
    // its keys; the crewmate has no arms to reach with.
    consoleLean.current +=
      ((getState() === "console" ? 1 : 0) - consoleLean.current) * Math.min(1, delta * 3);
    // Thinking before a reply: head tipped to one side, looking up a little,
    // swaying slowly, as someone weighing an answer (AO, 10 Dec 2026).
    thinkTilt.current +=
      ((getState() === "thinking" ? 1 : 0) - thinkTilt.current) * Math.min(1, delta * 3);
    fitted.rotation.x =
      Math.sin(t * 2.1) * 0.09 * amount +
      consoleLean.current * (0.2 + Math.sin(t * 6.5) * 0.025) -
      thinkTilt.current * 0.08;
    fitted.rotation.z = thinkTilt.current * (0.14 + Math.sin(t * 1.3) * 0.04);
  });

  // Face: random blinks + mouth moving while speaking. Registered after the
  // mixer (useAnimations) and the clip picker, so it layers on top.
  const face = useMemo(() => buildFaceRig(spec.face, model), [spec.face, model]);
  const [blinkSeed] = useState(() => Math.random());
  const nextBlinkAt = useRef(1 + blinkSeed * 3);
  const blinkStart = useRef(-1);
  const smileRef = useRef(0);
  useFrame(({ clock }, delta) => {
    if (!face) return;
    const t = clock.elapsedTime;
    if (blinkStart.current < 0 && t >= nextBlinkAt.current) blinkStart.current = t;
    let blink = 0;
    if (blinkStart.current >= 0) {
      const p = (t - blinkStart.current) / BLINK_SECONDS;
      if (p >= 1) {
        blinkStart.current = -1;
        // Now and then a quick double blink.
        nextBlinkAt.current = t + (Math.random() < 0.2 ? 0.18 : 2 + Math.random() * 4);
      } else {
        blink = Math.sin(Math.PI * p);
      }
    }
    const dancing = getState() === "dancing";
    const talking = speaking && !dancing;
    const mouth = talking
      ? 0.35 + 0.65 * Math.abs(Math.sin(t * 11 + Math.sin(t * 3.7) * 2))
      : 0;
    // Big happy grin while dancing (eases in and out).
    smileRef.current += ((dancing ? 1 : 0) - smileRef.current) * Math.min(1, delta * 6);
    face.apply(blink, mouth, currentClip.current?.toLowerCase() ?? "", smileRef.current);
  });

  // Sky Station: seated agents type. Small alternating wiggles of the
  // forearms and hands, layered on the sit pose after the mixer has run.
  const typingBones = useMemo(() => {
    
    // Only bones the sit clip drives: the mixer resets them every frame, so
    // the wiggle added on top never builds up.
    const sitName = names.find((candidate) => candidate.toLowerCase() === "sit");
    const sitClip = sitName ? actions[sitName]?.getClip() : undefined;
    if (!sitClip) return [];
    const driven = new Set(sitClip.tracks.map((track) => track.name.split(".")[0]));
    const found: Array<{ bone: THREE.Object3D; side: number; hand: boolean }> = [];
    model.traverse((child) => {
      if (!(child as THREE.Bone).isBone || !driven.has(child.name)) return;
      const name = child.name.toLowerCase();
      const side = name.includes("left") ? 1 : name.includes("right") ? -1 : 0;
      if (!side) return;
      if (/fore_?arm/.test(name)) found.push({ bone: child, side, hand: false });
      else if (/hand$/.test(name)) found.push({ bone: child, side, hand: true });
    });
    return found;
  }, [model, names, actions]);
  const typingLevel = useRef(0);
  useFrame(({ clock }, delta) => {
    if (typingBones.length === 0) return;
    const seated = currentClip.current?.toLowerCase() === "sit";
    typingLevel.current += ((seated ? 1 : 0) - typingLevel.current) * Math.min(1, delta * 3);
    if (typingLevel.current < 0.01) return;
    const t = clock.elapsedTime * variety;
    for (const { bone, side, hand } of typingBones) {
      // Each hand taps in bursts, the two hands out of step.
      const burst = 0.6 + 0.4 * Math.sin(t * 1.3 + side);
      const tap = Math.sin(t * 13 + (side > 0 ? 0 : Math.PI)) * burst;
      const amount = (hand ? 0.16 : 0.07) * typingLevel.current;
      bone.rotation.x += tap * amount;
      bone.rotation.z += tap * amount * 0.4 * side;
    }
  });

  return <primitive object={fitted} />;
}

const BLINK_SECONDS = 0.16;

type FaceRig = {
  apply: (blink: number, mouth: number, clip: string, smile: number) => void;
};

/**
 * Bones the clips may or may not animate: put back our own offset from the
 * last frame when the mixer didn't overwrite it, so offsets never pile up.
 */
function makeOffsetBone(node: THREE.Object3D) {
  const before = new THREE.Quaternion().copy(node.quaternion);
  const after = new THREE.Quaternion().copy(node.quaternion);
  const beforeScale = new THREE.Vector3().copy(node.scale);
  const afterScale = new THREE.Vector3().copy(node.scale);
  return {
    begin() {
      if (node.quaternion.equals(after)) node.quaternion.copy(before);
      if (node.scale.equals(afterScale)) node.scale.copy(beforeScale);
      before.copy(node.quaternion);
      beforeScale.copy(node.scale);
    },
    rotateZ(angle: number) {
      if (angle !== 0) node.rotateZ(angle);
    },
    rotateX(angle: number) {
      if (angle !== 0) node.rotateX(angle);
    },
    scaleX(k: number) {
      node.scale.x *= k;
    },
    end() {
      after.copy(node.quaternion);
      afterScale.copy(node.scale);
    },
  };
}

function buildFaceRig(kind: AgentGlbBodySpec["face"], model: THREE.Object3D): FaceRig | null {
  if (kind === "kevin-meshes") {
    // Lids / mouth / tongue are separate meshes kept tiny until needed.
    const lids = ["MCP_FaceAnim_EyeLeft_Blink", "MCP_FaceAnim_EyeRight_Blink"]
      .map((name) => model.getObjectByName(name))
      .filter((node): node is THREE.Object3D => Boolean(node));
    const mouthNode = model.getObjectByName("MCP_FaceAnim_Mouth");
    const tongue = model.getObjectByName("MCP_FaceAnim_Tongue");
    if (lids.length === 0 && !mouthNode) return null;
    return {
      apply(blink, mouth, clip, smile) {
        // The Talk clip already animates the whole face.
        if (clip === "talk") return;
        const lid = blink > 0.5 ? 1 : 0.001;
        for (const node of lids) node.scale.set(lid, lid, 1);
        // Keep the mouth's own shape: only a slight widening when dancing
        // (stretching it more looked deformed — AO, 1 Dec).
        const open = Math.max(mouth * 0.6, smile * 0.565);
        if (mouthNode) mouthNode.scale.set(1 + smile * 0.2, 0.035 + open, 1);
        if (tongue) {
          const k = open > 0.3 ? 1 : 0.001;
          tongue.scale.set(k * (1 + smile * 0.1), k, 1);
        }
      },
    };
  }
  if (kind === "stuart-bones") {
    const get = (name: string) => {
      const node = model.getObjectByName(name);
      return node ? makeOffsetBone(node) : null;
    };
    const topLids = ["Bip001_LidTopLeft_34", "Bip001_LidTopLeftOpp_33"].map(get);
    const bottomLids = ["Bip001_LidBottLeft_36", "Bip001_LidBottRight_35"].map(get);
    const iris = get("Bip001_EyeLeft_46");
    const jaw = get("Bip001_JAWL_37");
    const corners = [
      "Bip001_CornerLeft_48",
      "Bip001_CornerRigth_47",
      "Bip001_CornerLeftBott_45",
      "Bip001_CornerRigthBott_44",
    ].map(get);
    const all = [...topLids, ...bottomLids, iris, jaw, ...corners].filter(
      (bone): bone is ReturnType<typeof makeOffsetBone> => Boolean(bone),
    );
    if (all.length === 0) return null;
    return {
      apply(blink, mouth, _clip, smile) {
        for (const bone of all) bone.begin();
        // The lids can't fully meet on this rig: lower lid up, upper lid
        // down and the pupil narrowed reads as a blink at office size.
        for (const bone of topLids) bone?.rotateZ(1.4 * blink);
        for (const bone of bottomLids) bone?.rotateZ(-1.8 * blink);
        iris?.scaleX(1 - 0.65 * blink);
        jaw?.rotateZ(Math.max(0.32 * mouth, 0.45 * smile));
        // Mouth corners pulled up into a grin.
        for (const bone of corners) bone?.rotateZ(-0.6 * smile);
        for (const bone of all) bone.end();
      },
    };
  }
  if (kind === "jerry-bones") {
    // Found by test renders: upper-lid bones turn in opposite directions,
    // the pupil bones flatten the pupils, Osso_56 drops the jaw.
    const get = (name: string) => {
      const node = model.getObjectByName(name);
      return node ? makeOffsetBone(node) : null;
    };
    const lidLeft = get("Osso_9_42");
    const lidRight = get("Osso_13_53");
    const pupils = ["Osso_3_46", "Osso_4_45"].map(get);
    const jaw = get("Osso_56");
    const all = [lidLeft, lidRight, ...pupils, jaw].filter(
      (bone): bone is ReturnType<typeof makeOffsetBone> => Boolean(bone),
    );
    if (all.length === 0) return null;
    return {
      apply(blink, mouth, _clip, smile) {
        for (const bone of all) bone.begin();
        lidLeft?.rotateZ(0.9 * blink);
        lidRight?.rotateZ(-0.9 * blink);
        for (const bone of pupils) bone?.rotateX(0.55 * blink);
        jaw?.rotateX(Math.max(0.32 * mouth, 0.45 * smile));
        for (const bone of all) bone.end();
      },
    };
  }
  return null;
}
