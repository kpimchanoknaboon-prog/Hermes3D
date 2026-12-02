"use client";

import { useSyncExternalStore } from "react";

/**
 * Day: the office sits on a lawn under the HDRI sky.
 * Night: the office floats on an island in a starry sky, lit by warm lamps.
 * Kept in localStorage and switched live (no reload).
 */
export type SkyMode = "day" | "night";

const STORAGE_KEY = "hermes3d.skyMode";
const listeners = new Set<() => void>();

const read = (): SkyMode => {
  if (typeof window === "undefined") return "day";
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "night" ? "night" : "day";
  } catch {
    return "day";
  }
};

let current: SkyMode = read();

export const setSkyMode = (mode: SkyMode) => {
  current = mode;
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Storage blocked: still switch for this visit.
  }
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useSkyMode = (): SkyMode =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => "day",
  );
