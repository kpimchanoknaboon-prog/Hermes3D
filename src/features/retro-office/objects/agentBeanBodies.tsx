"use client";

import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";

/**
 * Original "mochi" team mascots drawn in code (no model files).
 * Round body, stubby legs/arms, blinking eyes and a face that follows
 * the agent's work status. Each agent gets its own outfit.
 */
export type BeanOutfit = "beret" | "hardhat" | "headset";

export type AgentBeanBodySpec = {
  body: string;
  cheek: string;
  outfit: BeanOutfit;
  accent: string;
  accent2: string;
  /** Overall height in agent-local units (voxel body is ~0.6). */
  height: number;
};

export const AGENT_BEAN_BODIES: Record<string, AgentBeanBodySpec> = {
  // Designer: lilac mochi, red beret + striped scarf.
  pixel: { body: "#b9a6f2", cheek: "#ff9fb6", outfit: "beret", accent: "#e0474c", accent2: "#3d7be0", height: 0.5 },
  // Fixer: mint mochi, orange hard hat + tool belt.
  "ช่างซ่อม": { body: "#7fd9c0", cheek: "#ff9f9f", outfit: "hardhat", accent: "#ff9d1c", accent2: "#6b4a2b", height: 0.52 },
  dev: { body: "#7fd9c0", cheek: "#ff9f9f", outfit: "hardhat", accent: "#ff9d1c", accent2: "#6b4a2b", height: 0.52 },
  // Intake desk: peach mochi, headset with mic + bow tie.
  "รับงาน": { body: "#ffb38a", cheek: "#ff7f8f", outfit: "headset", accent: "#2f3542", accent2: "#3db1e8", height: 0.48 },
  admin: { body: "#ffb38a", cheek: "#ff7f8f", outfit: "headset", accent: "#2f3542", accent2: "#3db1e8", height: 0.48 },
};

export const resolveAgentBeanBody = (
  name: string | null | undefined,
): AgentBeanBodySpec | null =>
  name ? (AGENT_BEAN_BODIES[name.trim().toLowerCase()] ?? null) : null;

type Mood = "calm" | "focus" | "happy" | "worried";

const DARK = "#2a2633";

export function AgentBeanBody({
  spec,
  getState,
  status,
}: {
  spec: AgentBeanBodySpec;
  getState: () => string | undefined;
  status: string | undefined;
}) {
  const root = useRef<THREE.Group>(null);
  const torso = useRef<THREE.Group>(null);
  const legL = useRef<THREE.Group>(null);
  const legR = useRef<THREE.Group>(null);
  const armL = useRef<THREE.Group>(null);
  const armR = useRef<THREE.Group>(null);
  const eyes = useRef<THREE.Group>(null);
  const happyEyes = useRef<THREE.Group>(null);
  const browL = useRef<THREE.Mesh>(null);
  const browR = useRef<THREE.Mesh>(null);
  const smile = useRef<THREE.Mesh>(null);
  const frown = useRef<THREE.Mesh>(null);
  const line = useRef<THREE.Mesh>(null);
  const prevStatus = useRef(status);
  const happyUntil = useRef(0);
  // Per-instance seeds, drawn once so copies never blink or step in lockstep.
  const [seeds] = useState(() => [Math.random(), Math.random()]);
  const nextBlink = useRef(1 + seeds[0] * 3);
  const walkPhase = useRef(seeds[1] * 10);

  const mats = useMemo(
    () => ({
      body: new THREE.MeshStandardMaterial({ color: spec.body, roughness: 0.55 }),
      dark: new THREE.MeshStandardMaterial({ color: DARK, roughness: 0.6 }),
      white: new THREE.MeshBasicMaterial({ color: "#ffffff" }),
      cheek: new THREE.MeshBasicMaterial({ color: spec.cheek, transparent: true, opacity: 0.75 }),
      accent: new THREE.MeshStandardMaterial({ color: spec.accent, roughness: 0.45 }),
      accent2: new THREE.MeshStandardMaterial({ color: spec.accent2, roughness: 0.5 }),
      shoe: new THREE.MeshStandardMaterial({ color: "#3b3346", roughness: 0.7 }),
      mouth: new THREE.MeshBasicMaterial({ color: "#5a2430" }),
    }),
    [spec],
  );

  const k = spec.height / 0.5;
  // Body proportions (unit height 0.5 before k).
  const BODY_R = 0.16;
  const BODY_Y = 0.27;
  const FACE_Z = BODY_R * 0.97;

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const s = getState();
    const walking = s === "walking";
    const sitting = s === "sitting";

    // Mood from work status.
    if (prevStatus.current === "working" && status !== "working" && status !== "error") {
      happyUntil.current = t + 5;
    }
    prevStatus.current = status;
    const mood: Mood =
      status === "error" ? "worried" : status === "working" ? "focus" : t < happyUntil.current ? "happy" : "calm";

    // Legs / arms.
    if (walking) walkPhase.current += delta * 11;
    const swing = walking ? Math.sin(walkPhase.current) * 0.7 : 0;
    const legX = sitting ? -1.45 : swing;
    if (legL.current) legL.current.rotation.x = THREE.MathUtils.lerp(legL.current.rotation.x, legX, 0.3);
    if (legR.current) legR.current.rotation.x = THREE.MathUtils.lerp(legR.current.rotation.x, sitting ? -1.45 : -swing, 0.3);
    const armSwing = walking ? swing * 0.8 : Math.sin(t * 1.6) * 0.05;
    const typing = sitting && mood === "focus" ? Math.sin(t * 14) * 0.12 : 0;
    if (armL.current) {
      armL.current.rotation.x = sitting ? -0.9 + typing : -armSwing;
      armL.current.rotation.z = mood === "happy" && !walking ? 2.3 + Math.sin(t * 9) * 0.25 : 0.35;
    }
    if (armR.current) {
      armR.current.rotation.x = sitting ? -0.9 - typing : armSwing;
      armR.current.rotation.z = -0.35;
    }

    // Body bob / squash.
    if (torso.current) {
      const bob = walking ? Math.abs(Math.sin(walkPhase.current)) * 0.018 : Math.sin(t * 2) * 0.004;
      torso.current.position.y = bob;
      const sq = 1 + Math.sin(t * 2) * 0.012;
      torso.current.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
      torso.current.rotation.z = walking ? Math.sin(walkPhase.current) * 0.05 : 0;
    }
    if (root.current) root.current.position.y = sitting ? -0.02 : 0;

    // Blink.
    let open = 1;
    if (t > nextBlink.current) {
      const p = (t - nextBlink.current) / 0.16;
      open = p < 1 ? Math.abs(1 - 2 * p) : 1;
      if (p >= 1) nextBlink.current = t + 2 + Math.random() * 3.5;
    }
    if (mood === "focus") open *= 0.75;
    if (eyes.current) {
      eyes.current.visible = mood !== "happy";
      eyes.current.scale.y = Math.max(0.08, open);
    }
    if (happyEyes.current) happyEyes.current.visible = mood === "happy";

    // Brows.
    const browTilt = mood === "worried" ? 0.45 : mood === "focus" ? -0.3 : 0;
    const browY = mood === "worried" ? 0.012 : mood === "focus" ? -0.006 : 0;
    if (browL.current) {
      browL.current.rotation.z = Math.PI / 2 + browTilt;
      browL.current.position.y = 0.075 + browY;
    }
    if (browR.current) {
      browR.current.rotation.z = Math.PI / 2 - browTilt;
      browR.current.position.y = 0.075 + browY;
    }

    // Mouth.
    if (smile.current) {
      smile.current.visible = mood === "calm" || mood === "happy";
      smile.current.scale.setScalar(mood === "happy" ? 1.35 : 1);
    }
    if (frown.current) {
      frown.current.visible = mood === "worried";
      frown.current.position.x = Math.sin(t * 6) * 0.003;
    }
    if (line.current) line.current.visible = mood === "focus";
  });

  const eyeX = 0.052;
  return (
    <group ref={root} scale={k}>
      {/* Legs (pivot at hip). */}
      {[
        [legL, 0.06],
        [legR, -0.06],
      ].map(([ref, x]) => (
        <group key={String(x)} ref={ref as React.RefObject<THREE.Group>} position={[x as number, 0.11, 0]}>
          <mesh position={[0, -0.045, 0]} material={mats.body} castShadow>
            <capsuleGeometry args={[0.03, 0.05, 4, 10]} />
          </mesh>
          <mesh position={[0, -0.095, 0.018]} scale={[1, 0.6, 1.35]} material={mats.shoe} castShadow>
            <sphereGeometry args={[0.038, 14, 10]} />
          </mesh>
        </group>
      ))}

      <group ref={torso}>
        {/* Body. */}
        <mesh position={[0, BODY_Y, 0]} scale={[1, 1.12, 0.95]} material={mats.body} castShadow>
          <sphereGeometry args={[BODY_R, 32, 24]} />
        </mesh>

        {/* Arms (pivot at shoulder). */}
        <group ref={armL} position={[BODY_R * 0.92, BODY_Y - 0.01, 0]}>
          <mesh position={[0.012, -0.045, 0]} material={mats.body} castShadow>
            <capsuleGeometry args={[0.024, 0.05, 4, 10]} />
          </mesh>
          <mesh position={[0.012, -0.088, 0]} material={mats.body}>
            <sphereGeometry args={[0.028, 12, 10]} />
          </mesh>
        </group>
        <group ref={armR} position={[-BODY_R * 0.92, BODY_Y - 0.01, 0]}>
          <mesh position={[-0.012, -0.045, 0]} material={mats.body} castShadow>
            <capsuleGeometry args={[0.024, 0.05, 4, 10]} />
          </mesh>
          <mesh position={[-0.012, -0.088, 0]} material={mats.body}>
            <sphereGeometry args={[0.028, 12, 10]} />
          </mesh>
        </group>

        {/* Face. */}
        <group position={[0, BODY_Y + 0.035, FACE_Z]}>
          <group ref={eyes}>
            {[eyeX, -eyeX].map((x) => (
              <group key={x} position={[x, 0.02, 0]}>
                <mesh scale={[0.8, 1, 0.45]} material={mats.dark}>
                  <sphereGeometry args={[0.026, 16, 12]} />
                </mesh>
                <mesh position={[0.008, 0.009, 0.011]} material={mats.white}>
                  <sphereGeometry args={[0.0075, 8, 6]} />
                </mesh>
              </group>
            ))}
          </group>
          <group ref={happyEyes} visible={false}>
            {[eyeX, -eyeX].map((x) => (
              <mesh key={x} position={[x, 0.012, 0.004]} material={mats.dark}>
                <torusGeometry args={[0.02, 0.006, 6, 16, Math.PI]} />
              </mesh>
            ))}
          </group>
          <mesh ref={browL} position={[eyeX, 0.075, -0.004]} material={mats.dark}>
            <capsuleGeometry args={[0.005, 0.026, 3, 6]} />
          </mesh>
          <mesh ref={browR} position={[-eyeX, 0.075, -0.004]} material={mats.dark}>
            <capsuleGeometry args={[0.005, 0.026, 3, 6]} />
          </mesh>
          <mesh position={[0.095, -0.03, -0.022]} rotation={[0, 0.5, 0]} material={mats.cheek}>
            <circleGeometry args={[0.02, 14]} />
          </mesh>
          <mesh position={[-0.095, -0.03, -0.022]} rotation={[0, -0.5, 0]} material={mats.cheek}>
            <circleGeometry args={[0.02, 14]} />
          </mesh>
          <mesh ref={smile} position={[0, -0.02, 0]} rotation={[0, 0, Math.PI]} material={mats.mouth}>
            <torusGeometry args={[0.022, 0.0055, 6, 16, Math.PI]} />
          </mesh>
          <mesh ref={frown} position={[0, -0.045, -0.002]} material={mats.mouth} visible={false}>
            <torusGeometry args={[0.018, 0.005, 6, 16, Math.PI]} />
          </mesh>
          <mesh ref={line} position={[0, -0.035, 0]} rotation={[0, 0, Math.PI / 2]} material={mats.mouth} visible={false}>
            <capsuleGeometry args={[0.005, 0.022, 3, 6]} />
          </mesh>
        </group>

        <Outfit spec={spec} mats={mats} bodyY={BODY_Y} bodyR={BODY_R} />
      </group>
    </group>
  );
}

function Outfit({
  spec,
  mats,
  bodyY,
  bodyR,
}: {
  spec: AgentBeanBodySpec;
  mats: Record<string, THREE.Material>;
  bodyY: number;
  bodyR: number;
}) {
  const top = bodyY + bodyR * 1.12;
  if (spec.outfit === "beret") {
    return (
      <group>
        {/* Beret tilted to one side + stem. */}
        <group position={[0.03, top - 0.012, -0.01]} rotation={[0.15, 0, -0.3]}>
          <mesh scale={[1, 0.32, 1]} material={mats.accent} castShadow>
            <sphereGeometry args={[0.105, 20, 12]} />
          </mesh>
          <mesh position={[0, 0.036, 0]} material={mats.accent}>
            <cylinderGeometry args={[0.006, 0.008, 0.02, 6]} />
          </mesh>
        </group>
        {/* Scarf: two-tone rings + tail. */}
        <mesh position={[0, bodyY - 0.07, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.accent2}>
          <torusGeometry args={[0.142, 0.022, 8, 28]} />
        </mesh>
        <mesh position={[0.06, bodyY - 0.13, 0.12]} rotation={[0.2, 0, 0.25]} material={mats.accent2}>
          <boxGeometry args={[0.04, 0.09, 0.016]} />
        </mesh>
        <mesh position={[0.061, bodyY - 0.11, 0.129]} rotation={[0.2, 0, 0.25]} material={mats.white}>
          <boxGeometry args={[0.04, 0.012, 0.004]} />
        </mesh>
      </group>
    );
  }
  if (spec.outfit === "hardhat") {
    return (
      <group>
        {/* Hard hat: dome + brim + ridge. */}
        <group position={[0, top - 0.035, 0]}>
          <mesh scale={[1, 0.8, 1]} material={mats.accent} castShadow>
            <sphereGeometry args={[0.1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          </mesh>
          <mesh position={[0, 0.002, 0.02]} material={mats.accent}>
            <cylinderGeometry args={[0.128, 0.128, 0.01, 24]} />
          </mesh>
          <mesh position={[0, 0.05, 0]} scale={[0.25, 1, 1]} material={mats.accent}>
            <sphereGeometry args={[0.1, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
          </mesh>
        </group>
        {/* Tool belt + wrench. */}
        <mesh position={[0, bodyY - 0.1, 0]} rotation={[Math.PI / 2, 0, 0]} material={mats.accent2}>
          <torusGeometry args={[0.136, 0.014, 6, 28]} />
        </mesh>
        <mesh position={[0, bodyY - 0.1, 0.145]} material={mats.accent}>
          <boxGeometry args={[0.03, 0.022, 0.01]} />
        </mesh>
        <group position={[-0.1, bodyY - 0.125, 0.09]} rotation={[0, -0.6, 0.15]}>
          <mesh material={mats.shoe}>
            <boxGeometry args={[0.012, 0.07, 0.008]} />
          </mesh>
          <mesh position={[0, 0.04, 0]} material={mats.shoe}>
            <torusGeometry args={[0.012, 0.005, 6, 10, Math.PI * 1.5]} />
          </mesh>
        </group>
      </group>
    );
  }
  return (
    <group>
      {/* Headset band + ear cups + mic boom. */}
      <mesh position={[0, bodyY + 0.03, -0.005]} rotation={[0, 0, 0]} material={mats.accent}>
        <torusGeometry args={[0.168, 0.009, 6, 28, Math.PI]} />
      </mesh>
      {[1, -1].map((side) => (
        <mesh key={side} position={[side * 0.165, bodyY + 0.03, -0.005]} rotation={[0, 0, Math.PI / 2]} material={mats.accent}>
          <cylinderGeometry args={[0.032, 0.032, 0.02, 16]} />
        </mesh>
      ))}
      <mesh position={[0.15, bodyY - 0.005, 0.07]} rotation={[0.9, 0.4, 0]} material={mats.accent}>
        <cylinderGeometry args={[0.004, 0.004, 0.11, 6]} />
      </mesh>
      <mesh position={[0.115, bodyY - 0.035, 0.12]} material={mats.accent2}>
        <sphereGeometry args={[0.011, 10, 8]} />
      </mesh>
      {/* Bow tie. */}
      <group position={[0, bodyY - 0.085, 0.145]} rotation={[-0.35, 0, 0]}>
        {[1, -1].map((side) => (
          <mesh key={side} position={[side * 0.022, 0, 0]} rotation={[0, 0, side * Math.PI / 2]} material={mats.accent2}>
            <coneGeometry args={[0.018, 0.034, 3]} />
          </mesh>
        ))}
        <mesh material={mats.accent2}>
          <sphereGeometry args={[0.01, 8, 6]} />
        </mesh>
      </group>
    </group>
  );
}
