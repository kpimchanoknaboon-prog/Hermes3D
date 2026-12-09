"use client";

import { Billboard, Text } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";
import {
  Box,
  SkeldBubble,
  crewHeadTexture,
  CHAT_BORDER,
  CHAT_RIM,
  INK,
  balanceLines,
  overlay,
  widthOf,
  type Measured,
} from "@/features/retro-office/objects/skeldBubble";
import type { ComponentProps } from "react";
import { useSymbolHeart } from "@/features/retro-office/objects/agentSymbols";
import {
  useOfficeHelpers,
  useOfficeReplyTokens,
  useOfficeHeartAt,
  useOfficeNotice,
  useOfficeTodos,
  type OfficeTodo,
} from "@/features/retro-office/state/officeSignals";
import { PROMPT_3D_REGULAR, PROMPT_3D_SEMIBOLD } from "@/features/retro-office/core/fonts3d";

/**
 * Hermes signals over a Skeld agent (AO, 3 Dec 2026), in the chat box look:
 * the task checklist beside the agent, hearts when someone says "good bot",
 * and a red-rimmed warning box (credits, model) above the head.
 */

const textProps = {
  renderOrder: 99999,
  "material-depthTest": false,
  "material-depthWrite": false,
  "material-toneMapped": false,
} as const;

// --- checklist --------------------------------------------------------------

const ROWS = 4;
const ROW_H = 0.085;
const ROW_FONT = 0.06;
const MARK = 0.042;
const CARD_PAD = 0.04;
const CARD_W = 0.78;
const MAX_CHARS = 26;
const MARK_COLOUR: Record<string, string> = {
  completed: "#2fae5a",
  in_progress: "#ef7d0d",
  pending: "#c4c4c4",
  cancelled: "#c4c4c4",
};

const shorten = (value: string) =>
  [...value].length > MAX_CHARS ? `${[...value].slice(0, MAX_CHARS - 1).join("")}…` : value;

/** Up to ROWS items around the first open one, so the current step shows. */
const visibleRows = (items: OfficeTodo[]) => {
  const open = items.findIndex((item) => item.status === "in_progress" || item.status === "pending");
  const start = open < 0 ? Math.max(0, items.length - ROWS) : Math.max(0, Math.min(open - 1, items.length - ROWS));
  return items.slice(start, start + ROWS);
};

export function SkeldTodoCard({ agentId, y, x }: { agentId: string; y: number; x: number }) {
  const items = useOfficeTodos(agentId);
  if (!items || items.length === 0) return null;
  const done = items.filter((item) => item.status === "completed").length;
  const rows = visibleRows(items);
  const height = CARD_PAD * 2 + ROW_H * (rows.length + 1);
  const left = -CARD_W / 2 + CARD_PAD;
  const top = height - CARD_PAD;
  return (
    <Billboard position={[0, y, 0]}>
      <group position={[x + CARD_W / 2, -height / 2, 0]}>
        <Box width={CARD_W} height={height} order={99990} withTail={false} rim={CHAT_RIM} border={CHAT_BORDER} />
        <Text
          font={PROMPT_3D_SEMIBOLD}
          position={[left, top, 0.002]}
          fontSize={ROW_FONT}
          fontWeight="bold"
          color={INK}
          outlineWidth={0.004}
          outlineColor={INK}
          anchorX="left"
          anchorY="top"
          {...textProps}
        >
          {`งาน ${done}/${items.length}`}
        </Text>
        {rows.map((item, index) => {
          const rowY = top - ROW_H * (index + 1) - ROW_H / 2 + 0.012;
          const colour = MARK_COLOUR[item.status] ?? MARK_COLOUR.pending;
          const finished = item.status === "completed" || item.status === "cancelled";
          return (
            <group key={`${index}:${item.content}`}>
              <mesh position={[left + MARK / 2, rowY, 0.002]} renderOrder={99998}>
                <planeGeometry args={[MARK, MARK]} />
                <meshBasicMaterial color={colour} {...overlay} />
              </mesh>
              <Text
                font={PROMPT_3D_REGULAR}
                position={[left + MARK + 0.03, rowY, 0.002]}
                fontSize={ROW_FONT}
                color={finished ? "#8a8a8a" : INK}
                outlineWidth={item.status === "in_progress" ? 0.004 : 0.002}
                outlineColor={finished ? "#8a8a8a" : INK}
                anchorX="left"
                anchorY="middle"
                {...textProps}
              >
                {shorten(item.content)}
              </Text>
            </group>
          );
        })}
      </group>
    </Billboard>
  );
}

// --- hearts -----------------------------------------------------------------

let heartTexture: THREE.CanvasTexture | null = null;
const getHeartTexture = () => {
  if (heartTexture) return heartTexture;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#ff4d7d";
    ctx.strokeStyle = "#111111";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(32, 54);
    ctx.bezierCurveTo(4, 34, 6, 10, 22, 10);
    ctx.bezierCurveTo(28, 10, 31, 14, 32, 18);
    ctx.bezierCurveTo(33, 14, 36, 10, 42, 10);
    ctx.bezierCurveTo(58, 10, 60, 34, 32, 54);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  heartTexture = new THREE.CanvasTexture(canvas);
  heartTexture.colorSpace = THREE.SRGBColorSpace;
  return heartTexture;
};

const HEART_MS = 1800;
const HEARTS = [
  { x: -0.12, delay: 0 },
  { x: 0.1, delay: 0.18 },
  { x: 0, delay: 0.36 },
];

export function SkeldHearts({ agentId, y }: { agentId: string; y: number }) {
  const at = useOfficeHeartAt(agentId);
  const group = useRef<THREE.Group>(null);
  const texture = useMemo(() => (typeof document === "undefined" ? null : getHeartTexture()), []);
  // The 3D heart from the symbols pack (AO, 5 Dec 2026); the drawn heart is
  // kept for when the pack has none.
  const heart = useSymbolHeart();
  useFrame(() => {
    const root = group.current;
    if (!root) return;
    const t = (Date.now() - at) / HEART_MS;
    root.visible = at > 0 && t < 1.25;
    if (!root.visible) return;
    root.children.forEach((child, index) => {
      const local = Math.min(1, Math.max(0, (t - HEARTS[index].delay) / 0.8));
      child.visible = t >= HEARTS[index].delay && local < 1;
      child.position.set(HEARTS[index].x + Math.sin(local * 6 + index) * 0.03, local * 0.45, 0);
      const scale = 0.13 * Math.min(1, local * 4) * (1 - local * 0.3);
      child.scale.set(scale, scale, heart ? scale : 1);
      const material = (child as THREE.Mesh).material as THREE.Material;
      material.opacity = 1 - Math.max(0, local - 0.6) / 0.4;
    });
  });
  if (!texture) return null;
  return (
    <Billboard position={[0, y, 0]}>
      <group ref={group} visible={false}>
        {HEARTS.map((_, index) =>
          heart ? (
            <mesh key={index} geometry={heart} renderOrder={99997}>
              <meshToonMaterial color="#ff3b5c" depthTest={false} depthWrite={false} transparent toneMapped={false} />
            </mesh>
          ) : (
            <sprite key={index} renderOrder={99997}>
              <spriteMaterial map={texture} depthTest={false} depthWrite={false} transparent toneMapped={false} />
            </sprite>
          ),
        )}
      </group>
    </Billboard>
  );
}

// --- warning ----------------------------------------------------------------

const NOTICE_FONT = 0.07;
const NOTICE_PAD = 0.04;

export function SkeldNotice({ agentId, bottom }: { agentId: string; bottom: number }) {
  const notice = useOfficeNotice(agentId);
  const [size, setSize] = useState({ w: 0.5, h: NOTICE_FONT * 1.2 });
  const text = useMemo(() => (notice ? balanceLines(notice.text, NOTICE_FONT, 0.9) : ""), [notice]);
  if (!notice || !notice.text) return null;
  const width = size.w + NOTICE_PAD * 2 + 0.09;
  const height = size.h + NOTICE_PAD * 2;
  return (
    <Billboard position={[0, bottom, 0]}>
      <Box width={width} height={height} order={99996} withTail={false} rim="#e0251b" border={CHAT_BORDER * 1.5} />
      <Text
        font={PROMPT_3D_SEMIBOLD}
        position={[-width / 2 + NOTICE_PAD + 0.03, height / 2, 0.002]}
        fontSize={0.09}
        fontWeight="bold"
        color="#e0251b"
        outlineWidth={0.006}
        outlineColor="#e0251b"
        anchorX="center"
        anchorY="middle"
        {...textProps}
      >
        !
      </Text>
      <Text
        font={PROMPT_3D_REGULAR}
        position={[-width / 2 + NOTICE_PAD + 0.09, height / 2, 0.002]}
        fontSize={NOTICE_FONT}
        color={INK}
        outlineWidth={0.0025}
        outlineColor={INK}
        anchorX="left"
        anchorY="middle"
        maxWidth={1.1}
        lineHeight={1.1}
        {...textProps}
        onSync={(troika: Measured) => {
          const next = widthOf(troika);
          if (next && (Math.abs(next.w - size.w) > 0.004 || Math.abs(next.h - size.h) > 0.004)) setSize(next);
        }}
      >
        {text}
      </Text>
    </Billboard>
  );
}

// --- reply with its token count ---------------------------------------------

/** SkeldBubble with the tokens the agent's latest reply used. */
export function SkeldReplyBubble({ agentId, ...props }: { agentId: string } & ComponentProps<typeof SkeldBubble>) {
  const tokens = useOfficeReplyTokens(agentId);
  return <SkeldBubble {...props} tokens={props.kind === "speech" ? tokens : 0} />;
}

// --- helpers (subagents) ----------------------------------------------------

const HELPER_SIZE = 0.2;
const HELPER_RADIUS = 0.42;

/**
 * Little crewmates in the agent's colour that trot round it while its
 * helpers (subagents) work, and go when they finish.
 */
export function SkeldHelpers({ agentId, colour }: { agentId: string; colour: string }) {
  const count = useOfficeHelpers(agentId);
  const texture = useMemo(() => (typeof document === "undefined" ? null : crewHeadTexture(colour)), [colour]);
  const group = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    const root = group.current;
    if (!root) return;
    // Read, don't call getElapsedTime(): the canvas runs frameloop="never"
    // (FrameRateCap) and getElapsedTime() would restart the clock off-grid.
    const time = clock.elapsedTime;
    root.children.forEach((child, index) => {
      const angle = time * 0.9 + (index / Math.max(count, 1)) * Math.PI * 2;
      const hop = Math.abs(Math.sin(time * 7 + index * 1.3)) * 0.05;
      child.position.set(Math.cos(angle) * HELPER_RADIUS, HELPER_SIZE / 2 + hop, Math.sin(angle) * HELPER_RADIUS);
    });
  });
  if (!texture || count <= 0) return null;
  return (
    <group ref={group}>
      {Array.from({ length: count }, (_, index) => (
        <sprite key={index} scale={[HELPER_SIZE, HELPER_SIZE, 1]} renderOrder={99980}>
          <spriteMaterial map={texture} transparent toneMapped={false} />
        </sprite>
      ))}
    </group>
  );
}
