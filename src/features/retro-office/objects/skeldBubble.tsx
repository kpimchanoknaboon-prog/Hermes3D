"use client";

import { Billboard, Text } from "@react-three/drei";
import { useEffect, useMemo, useState } from "react";
import * as THREE from "three";

/**
 * The Skeld's labels in the game's own look (AO, 3 Dec 2026, from in-game
 * screenshots): white boxes with a thick black outline. A reply shows the
 * agent's crewmate head on the left, its name small on top and the message
 * under it; "..." and "!" are small speech bubbles with a tail; the name is
 * bold white text with a black outline, no plate.
 */

const BORDER = 0.014;
const RADIUS = 0.05;
const TAIL_W = 0.07;
const TAIL_H = 0.05;
const PAD = 0.045;
const ICON = 0.15;
const GAP = 0.035;
const NAME_FONT = 0.05;
const MSG_FONT = 0.08;
const MSG_MAX_W = 1.5;
const INK = "#111111";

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
const crewHeadTexture = (colour: string) => {
  const cached = headCache.get(colour);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const shade = `#${new THREE.Color(colour).multiplyScalar(0.7).getHexString()}`;
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#000";
  ctx.lineJoin = "round";
  // backpack
  ctx.fillStyle = shade;
  ctx.beginPath();
  ctx.roundRect(14, 50, 30, 62, 10);
  ctx.fill();
  ctx.stroke();
  // body: a dome cut off at the bottom of the frame
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(30, 124);
  ctx.lineTo(30, 54);
  ctx.bezierCurveTo(30, 10, 104, 10, 104, 54);
  ctx.lineTo(104, 124);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // visor
  ctx.fillStyle = "#9cd3e2";
  ctx.beginPath();
  ctx.ellipse(80, 56, 30, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.ellipse(86, 49, 13, 6, 0, 0, Math.PI * 2);
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  headCache.set(colour, texture);
  return texture;
};

type Measured = { textRenderInfo?: { blockBounds?: number[] } };
const widthOf = (troika: Measured) => {
  const bounds = troika.textRenderInfo?.blockBounds;
  return bounds ? { w: bounds[2] - bounds[0], h: bounds[3] - bounds[1] } : null;
};

// Drawn over the scene like the other labels.
const overlay = { depthTest: false, depthWrite: false, transparent: true } as const;

/** A white box with a black rim and a tail, its tail tip at y = 0. */
function Box({ width, height, order }: { width: number; height: number; order: number }) {
  const geometry = useMemo(
    () => ({
      rim: roundedRect(width + BORDER * 2, height + BORDER * 2, RADIUS + BORDER),
      fill: roundedRect(width, height, RADIUS),
      tailRim: tail(TAIL_W + BORDER * 3, TAIL_H + BORDER * 1.6),
      tailFill: tail(TAIL_W, TAIL_H),
    }),
    [width, height],
  );
  useEffect(
    () => () => Object.values(geometry).forEach((item) => item.dispose()),
    [geometry],
  );
  const centre = TAIL_H + height / 2;
  return (
    <>
      <mesh geometry={geometry.rim} position={[0, centre, 0]} renderOrder={order}>
        <meshBasicMaterial color="#000000" {...overlay} />
      </mesh>
      <mesh geometry={geometry.tailRim} position={[0, TAIL_H + BORDER * 0.4, 0]} renderOrder={order}>
        <meshBasicMaterial color="#000000" {...overlay} />
      </mesh>
      <mesh geometry={geometry.fill} position={[0, centre, 0.0005]} renderOrder={order + 1}>
        <meshBasicMaterial color="#ffffff" {...overlay} />
      </mesh>
      <mesh geometry={geometry.tailFill} position={[0, TAIL_H + 0.004, 0.0006]} renderOrder={order + 1}>
        <meshBasicMaterial color="#ffffff" {...overlay} />
      </mesh>
    </>
  );
}

export function SkeldNameLabel({ name, y }: { name: string; y: number }) {
  return (
    <Billboard position={[0, y, 0]}>
      <Text
        fontSize={0.085}
        fontWeight="bold"
        color="#ffffff"
        outlineWidth={0.011}
        outlineColor="#000000"
        anchorX="center"
        anchorY="middle"
        renderOrder={99990}
        material-depthTest={false}
        material-depthWrite={false}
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
}: {
  kind: "speech" | "dots" | "error";
  name: string;
  colour: string;
  text: string;
  /** Height of the tail's tip above the agent's feet. */
  bottom: number;
}) {
  const [nameSize, setNameSize] = useState({ w: 0.2, h: NAME_FONT });
  const [msgSize, setMsgSize] = useState({ w: 0.4, h: MSG_FONT * 1.3 });
  const head = useMemo(() => crewHeadTexture(colour), [colour]);

  if (kind !== "speech") {
    const width = 0.17;
    const height = 0.12;
    return (
      <Billboard position={[0, bottom, 0]}>
        <Box width={width} height={height} order={99996} />
        <Text
          position={[0, TAIL_H + height / 2 + (kind === "dots" ? 0.012 : 0), 0.002]}
          fontSize={kind === "dots" ? 0.09 : 0.1}
          fontWeight="bold"
          color={kind === "dots" ? INK : "#e0251b"}
          anchorX="center"
          anchorY="middle"
          renderOrder={99999}
          material-depthTest={false}
          material-depthWrite={false}
        >
          {kind === "dots" ? "..." : "!"}
        </Text>
      </Billboard>
    );
  }

  const contentW = Math.max(nameSize.w, msgSize.w);
  const width = PAD + ICON + GAP + contentW + PAD;
  const textH = nameSize.h + 0.012 + msgSize.h;
  const height = PAD * 2 + Math.max(ICON, textH);
  const top = TAIL_H + height - PAD;
  const left = -width / 2 + PAD;
  const textX = left + ICON + GAP;
  return (
    <Billboard position={[0, bottom, 0]}>
      <Box width={width} height={height} order={99996} />
      <mesh position={[left + ICON / 2, TAIL_H + height / 2, 0.002]} renderOrder={99998}>
        <planeGeometry args={[ICON, ICON]} />
        <meshBasicMaterial map={head} {...overlay} />
      </mesh>
      <Text
        position={[textX, top, 0.002]}
        fontSize={NAME_FONT}
        color="#3a3a3a"
        anchorX="left"
        anchorY="top"
        renderOrder={99999}
        material-depthTest={false}
        material-depthWrite={false}
        onSync={(troika: Measured) => {
          const size = widthOf(troika);
          if (size && (Math.abs(size.w - nameSize.w) > 0.004 || Math.abs(size.h - nameSize.h) > 0.004)) setNameSize(size);
        }}
      >
        {name}
      </Text>
      <Text
        position={[textX, top - nameSize.h - 0.012, 0.002]}
        fontSize={MSG_FONT}
        fontWeight="bold"
        color={INK}
        anchorX="left"
        anchorY="top"
        maxWidth={MSG_MAX_W}
        lineHeight={1.25}
        renderOrder={99999}
        material-depthTest={false}
        material-depthWrite={false}
        onSync={(troika: Measured) => {
          const size = widthOf(troika);
          if (size && (Math.abs(size.w - msgSize.w) > 0.004 || Math.abs(size.h - msgSize.h) > 0.004)) setMsgSize(size);
        }}
      >
        {text}
      </Text>
    </Billboard>
  );
}
