"use client";

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";

/**
 * Small emoji "mood" badge floating above an agent's head, driven by status:
 * working → 💭, error → 😰, and 😊 for a few seconds after work finishes.
 * Drawn on a canvas sprite so the system emoji font is used.
 */
const textureCache = new Map<string, THREE.CanvasTexture>();

const getEmojiTexture = (emoji: string) => {
  const cached = textureCache.get(emoji);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    // No frame behind the emoji (AO, 3 Dec 2026); a soft shadow keeps it legible.
    ctx.shadowColor = "rgba(0,0,0,0.45)";
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    ctx.font = "76px 'Segoe UI Emoji','Apple Color Emoji','Noto Color Emoji',sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(emoji, 64, 70);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(emoji, texture);
  return texture;
};

const HAPPY_MS = 5000;

export function AgentEmotionBadge({
  status,
  height,
  x = 0.16,
}: {
  status: "working" | "idle" | "error";
  height: number;
  /** Sideways offset: beside the nameplate. */
  x?: number;
}) {
  const previous = useRef(status);
  const [happyUntil, setHappyUntil] = useState(0);
  const [, forceTick] = useState(0);

  useEffect(() => {
    if (previous.current === "working" && status === "idle") {
      const until = Date.now() + HAPPY_MS;
      setHappyUntil(until);
      const timer = window.setTimeout(() => forceTick((n) => n + 1), HAPPY_MS + 50);
      previous.current = status;
      return () => window.clearTimeout(timer);
    }
    previous.current = status;
    return undefined;
  }, [status]);

  const emoji =
    status === "error"
      ? "😰"
      : status === "working"
        ? "💭"
        : happyUntil > Date.now()
          ? "😊"
          : null;
  const texture = useMemo(() => (emoji ? getEmojiTexture(emoji) : null), [emoji]);
  const spriteRef = useRef<THREE.Sprite>(null);

  useFrame(({ clock }) => {
    if (!spriteRef.current) return;
    spriteRef.current.position.set(x, height + Math.sin(clock.elapsedTime * 2.4) * 0.015, 0);
  });

  if (!texture) return null;
  return (
    <sprite ref={spriteRef} position={[x, height, 0]} scale={[0.15, 0.15, 0.15]}>
      <spriteMaterial map={texture} transparent depthWrite={false} />
    </sprite>
  );
}
