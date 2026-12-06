"use client";

import { Billboard, Text } from "@react-three/drei";
import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";
import { drawCrewHead } from "@/lib/avatars/crewPortrait";
import { PROMPT_3D_REGULAR, PROMPT_3D_SEMIBOLD } from "@/features/retro-office/core/fonts3d";

/**
 * The Skeld's labels in the game's own look (AO, 3 Dec 2026, from in-game
 * screenshots): white boxes with a thick black outline. A reply shows the
 * agent's crewmate head on the left, its name small on top and the message
 * under it; "..." and "!" are small speech bubbles with a tail; the name is
 * bold white text with a black outline, no plate.
 */

/**
 * The whole chat box drawn at 3/4 size (AO, 5 Dec 2026: it covered too much
 * of the ship), shrunk towards its tail's tip so it stays over the agent.
 */
const BUBBLE_SCALE = 0.75;
const BORDER = 0.024;
const RADIUS = 0.05;
const TAIL_W = 0.07;
const TAIL_H = 0.05;
const PAD = 0.065;
const ICON = 0.25;
const GAP = 0.05;
const NAME_FONT = 0.088;
const MSG_FONT = 0.088;
/** One line's width: two lines of this hold the ~120-letter reply. */
const MSG_MAX_W = 2.6;
/** Thai marks sit above and below the line: 1.1 let them touch. */
const MSG_LINE = 1.55;
const NAME_GAP = 0.025;
const TOKEN_FONT = 0.05;
const formatTokens = (tokens: number) =>
  tokens >= 1000 ? `${(tokens / 1000).toFixed(tokens >= 10000 ? 0 : 1)}k` : String(Math.round(tokens));

/**
 * Troika only wraps at spaces and dashes, and Thai has no spaces between
 * words, so a Thai reply broke into long uneven runs (and hair spaces between
 * words showed as full gaps). So the lines are laid out here: split into
 * words (Intl.Segmenter), measure them on a canvas, and break into lines of
 * about equal length (balanced, not greedy) with newlines.
 */
const wordSegmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter("th", { granularity: "word" })
    : null;
let measureCtx: CanvasRenderingContext2D | null = null;
const measure = (value: string) => {
  if (!measureCtx) {
    measureCtx = document.createElement("canvas").getContext("2d");
    if (measureCtx) measureCtx.font = '100px "Prompt", "Noto Sans Thai", Tahoma, sans-serif';
  }
  return measureCtx ? measureCtx.measureText(value).width / 100 : value.length * 0.5;
};
export const balanceLines = (value: string, fontSize: number, maxWidth: number, maxLines = 0) => {
  if (!wordSegmenter) return value;
  let words = [...wordSegmenter.segment(value)].map(({ segment }) => segment);
  let widths = words.map((word) => measure(word) * fontSize);
  let total = widths.reduce((sum, width) => sum + width, 0);
  if (total <= maxWidth) return value;
  if (maxLines === 2) {
    // Chat box (AO 3 Dec 2026): never more than two lines, both about the
    // same length. Too long: cut at a word and end with "…".
    const room = maxWidth * 2 * 0.96 - measure("…") * fontSize;
    if (total > room) {
      let used = 0;
      let keep = 0;
      while (keep < words.length && used + widths[keep] <= room) used += widths[keep++];
      words = [...words.slice(0, keep), "…"];
      widths = words.map((word) => measure(word) * fontSize);
      total = widths.reduce((sum, width) => sum + width, 0);
    }
    // The break that makes the longer of the two lines shortest.
    let best = 0;
    let bestWidth = Infinity;
    let left = 0;
    for (let index = 1; index < words.length; index += 1) {
      left += widths[index - 1];
      if (words[index].trim() === "" || words[index] === "…") continue;
      const longer = Math.max(left, total - left);
      if (longer < bestWidth) {
        bestWidth = longer;
        best = index;
      }
    }
    if (!best) return words.join("");
    return `${words.slice(0, best).join("").trimEnd()}\n${words.slice(best).join("").trimStart()}`;
  }
  const target = total / Math.ceil(total / maxWidth);
  const lines: string[] = [];
  let line = "";
  let width = 0;
  words.forEach((word, index) => {
    const w = widths[index];
    const blank = word.trim() === "";
    if (line && !blank && (width + w > maxWidth || width + w / 2 > target)) {
      lines.push(line.trimEnd());
      line = "";
      width = 0;
    }
    if (!line && blank) return;
    line += word;
    width += w;
  });
  if (line.trim()) lines.push(line.trimEnd());
  return lines.join("\n");
};
export const INK = "#111111";
/** Off-white: pure white crosses the scene's bloom threshold and glows over
 * the rim and the text (it read grey and outline-less). */
const PAPER = "#ececec";
/** The chat box's thin grey rim, as in the game's chat. */
export const CHAT_RIM = "#8a8a8a";
export const CHAT_BORDER = 0.012;

const roundedRect = (width: number, height: number, radius: number) => {
  const r = Math.min(radius, width / 2, height / 2);
  const x = -width / 2;
  const y = -height / 2;
  const shape = new THREE.Shape();
  shape.moveTo(x + r, y);
  shape.lineTo(x + width - r, y);
  shape.quadraticCurveTo(x + width, y, x + width, y + r);
  shape.lineTo(x + width, y + height - r);
  shape.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  shape.lineTo(x + r, y + height);
  shape.quadraticCurveTo(x, y + height, x, y + height - r);
  shape.lineTo(x, y + r);
  shape.quadraticCurveTo(x, y, x + r, y);
  return new THREE.ShapeGeometry(shape, 6);
};

/** A downward tail whose top edge tucks into the box. */
const tail = (width: number, height: number) => {
  const shape = new THREE.Shape();
  shape.moveTo(-width / 2, 0);
  shape.lineTo(width / 2, 0);
  shape.lineTo(0, -height);
  shape.closePath();
  return new THREE.ShapeGeometry(shape);
};

const headCache = new Map<string, THREE.CanvasTexture>();
/** A little crewmate head-and-shoulders in the agent's colour. */
export const crewHeadTexture = (colour: string) => {
  const cached = headCache.get(colour);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  drawCrewHead(ctx, colour);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  headCache.set(colour, texture);
  return texture;
};

export type Measured = { textRenderInfo?: { blockBounds?: number[] } };
export const widthOf = (troika: Measured) => {
  const bounds = troika.textRenderInfo?.blockBounds;
  return bounds ? { w: bounds[2] - bounds[0], h: bounds[3] - bounds[1] } : null;
};

// Drawn over the scene like the other labels.
export const overlay = { depthTest: false, depthWrite: false, transparent: true, toneMapped: false } as const;

/** A white box with a black rim and a tail, its tail tip at y = 0. */
export function Box({
  width,
  height,
  order,
  withTail = true,
  rim = "#000000",
  border = BORDER,
}: {
  width: number;
  height: number;
  order: number;
  withTail?: boolean;
  rim?: string;
  border?: number;
}) {
  const BORDER = border;
  const geometry = useMemo(
    () => ({
      rim: roundedRect(width + BORDER * 2, height + BORDER * 2, RADIUS + BORDER),
      fill: roundedRect(width, height, RADIUS),
      tailRim: tail(TAIL_W + BORDER * 3, TAIL_H + BORDER * 1.6),
      tailFill: tail(TAIL_W, TAIL_H),
    }),
    [width, height, BORDER],
  );
  useEffect(
    () => () => Object.values(geometry).forEach((item) => item.dispose()),
    [geometry],
  );
  const centre = (withTail ? TAIL_H : 0) + height / 2;
  return (
    <>
      <mesh geometry={geometry.rim} position={[0, centre, 0]} renderOrder={order}>
        <meshBasicMaterial color={rim} {...overlay} />
      </mesh>
      <mesh visible={withTail} geometry={geometry.tailRim} position={[0, TAIL_H + BORDER * 0.4, 0]} renderOrder={order}>
        <meshBasicMaterial color={rim} {...overlay} />
      </mesh>
      <mesh geometry={geometry.fill} position={[0, centre, 0.0005]} renderOrder={order + 1}>
        <meshBasicMaterial color={PAPER} {...overlay} />
      </mesh>
      <mesh visible={withTail} geometry={geometry.tailFill} position={[0, TAIL_H + 0.004, 0.0006]} renderOrder={order + 1}>
        <meshBasicMaterial color={PAPER} {...overlay} />
      </mesh>
    </>
  );
}

export function SkeldNameLabel({ name, y }: { name: string; y: number }) {
  return (
    <Billboard position={[0, y, 0]}>
      <Text
        font={PROMPT_3D_SEMIBOLD}
        fontSize={0.09}
        fontWeight="bold"
        color="#f0f0f0"
        outlineWidth={0.014}
        outlineColor="#000000"
        anchorX="center"
        anchorY="middle"
        renderOrder={99990}
        material-depthTest={false}
        material-depthWrite={false}
        material-toneMapped={false}
      >
        {name}
      </Text>
    </Billboard>
  );
}

export function SkeldBubble({
  kind,
  name,
  colour,
  text,
  bottom,
  tokens = 0,
}: {
  kind: "speech" | "dots" | "error";
  name: string;
  colour: string;
  text: string;
  /** Height above the agent's feet of the tail's tip (the chat box's bottom). */
  bottom: number;
  /** Tokens the reply used: a small grey line under it when > 0. */
  tokens?: number;
}) {
  const [nameSize, setNameSize] = useState({ w: 0.2, h: NAME_FONT });
  const [msgSize, setMsgSize] = useState({ w: 0.4, h: MSG_FONT * 1.3 });
  const head = useMemo(() => crewHeadTexture(colour), [colour]);
  const wrapped = useMemo(() => balanceLines(text, MSG_FONT, MSG_MAX_W, 2), [text]);

  if (kind !== "speech") {
    const width = 0.17;
    const height = 0.12;
    return (
      <Billboard position={[0, bottom, 0]} scale={BUBBLE_SCALE}>
        <Box width={width} height={height} order={99996} rim={CHAT_RIM} border={CHAT_BORDER} />
        <Text
          font={PROMPT_3D_SEMIBOLD}
          position={[0, TAIL_H + height / 2 + (kind === "dots" ? 0.012 : 0), 0.002]}
          fontSize={kind === "dots" ? 0.09 : 0.1}
          fontWeight="bold"
          color={kind === "dots" ? INK : "#e0251b"}
          outlineWidth={0.006}
          outlineColor={kind === "dots" ? INK : "#e0251b"}
          anchorX="center"
          anchorY="middle"
          renderOrder={99999}
          material-depthTest={false}
          material-depthWrite={false}
        material-toneMapped={false}
        >
          {kind === "dots" ? "..." : "!"}
        </Text>
      </Billboard>
    );
  }

  const contentW = Math.max(nameSize.w, msgSize.w);
  const width = PAD + ICON + GAP + contentW + PAD;
  const tokenLine = tokens > 0 ? TOKEN_FONT * 1.6 : 0;
  const textH = nameSize.h + NAME_GAP + msgSize.h + tokenLine;
  const height = PAD * 2 + Math.max(ICON, textH);
  const top = height - PAD;
  const left = -width / 2 + PAD;
  const textX = left + ICON + GAP;
  return (
    <Billboard position={[0, bottom, 0]} scale={BUBBLE_SCALE}>
      <Box width={width} height={height} order={99996} withTail={false} rim={CHAT_RIM} border={CHAT_BORDER} />
      <mesh position={[left + ICON / 2, height / 2, 0.002]} renderOrder={99998}>
        <planeGeometry args={[ICON, ICON]} />
        <meshBasicMaterial map={head} {...overlay} />
      </mesh>
      <Text
        font={PROMPT_3D_SEMIBOLD}
        position={[textX, top, 0.002]}
        lineHeight={1.05}
        fontSize={NAME_FONT}
        fontWeight="bold"
        color={INK}
        outlineWidth={0.005}
        outlineColor={INK}
        anchorX="left"
        anchorY="top"
        renderOrder={99999}
        material-depthTest={false}
        material-depthWrite={false}
        material-toneMapped={false}
        onSync={(troika: Measured) => {
          const size = widthOf(troika);
          if (size && (Math.abs(size.w - nameSize.w) > 0.004 || Math.abs(size.h - nameSize.h) > 0.004)) setNameSize(size);
        }}
      >
        {name}
      </Text>
      <Text
        font={PROMPT_3D_REGULAR}
        position={[textX, top - nameSize.h - NAME_GAP, 0.002]}
        fontSize={MSG_FONT}
        color={INK}
        outlineWidth={0.0025}
        outlineColor={INK}
        anchorX="left"
        anchorY="top"
        maxWidth={MSG_MAX_W * 1.2}
        lineHeight={MSG_LINE}
        renderOrder={99999}
        material-depthTest={false}
        material-depthWrite={false}
        material-toneMapped={false}
        onSync={(troika: Measured) => {
          const size = widthOf(troika);
          if (size && (Math.abs(size.w - msgSize.w) > 0.004 || Math.abs(size.h - msgSize.h) > 0.004)) setMsgSize(size);
        }}
      >
        {wrapped}
      </Text>
      {tokens > 0 ? (
        <Text
          font={PROMPT_3D_REGULAR}
          position={[width / 2 - PAD, PAD, 0.002]}
          fontSize={TOKEN_FONT}
          color="#8a8a8a"
          outlineWidth={0.002}
          outlineColor="#8a8a8a"
          anchorX="right"
          anchorY="bottom"
          renderOrder={99999}
          material-depthTest={false}
          material-depthWrite={false}
          material-toneMapped={false}
        >
          {`ใช้ ${formatTokens(tokens)} โทเค็น`}
        </Text>
      ) : null}
    </Billboard>
  );
}
