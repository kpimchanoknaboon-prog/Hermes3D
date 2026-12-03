"use client";

import { useSyncExternalStore } from "react";

/**
 * The hat each crewmate wears in the Skeld (AO, 3 Dec 2026), picked in the
 * hat panel and kept in this browser (localStorage). The hats are meshes
 * "hat_<id>" inside crewmate2.glb (blender/crewmate2_build.py).
 */

export const AGENT_HATS: Array<{ id: string; label: string }> = [
  { id: "", label: "ไม่ใส่" },
  { id: "crown", label: "มงกุฎ" },
  { id: "cap", label: "หมวกแก๊ป" },
  { id: "beanie", label: "หมวกไหมพรม" },
  { id: "jester", label: "หมวกแหลม" },
  { id: "viking", label: "หมวกไวกิ้ง" },
  { id: "hardhat", label: "หมวกช่าง" },
  { id: "fez", label: "หมวกเฟซ" },
  { id: "antenna", label: "เสาอากาศ" },
  { id: "egg", label: "ไข่ดาว" },
  { id: "glove", label: "ถุงมือยาง" },
  { id: "plunger", label: "ที่ปั๊มส้วม" },
  { id: "paper", label: "ทิชชู่" },
];

const KEY = "hermes3d.agentHats";
let hats: Record<string, string> | null = null;
const listeners = new Set<() => void>();
const load = () => {
  if (hats) return hats;
  try {
    hats = JSON.parse(window.localStorage.getItem(KEY) ?? "{}") as Record<string, string>;
    // Renamed 3 Dec 2026: ช่างซ่อม -> dev, รับงาน -> admin.
    for (const [from, to] of [["ช่างซ่อม", "dev"], ["รับงาน", "admin"]]) {
      if (hats[from] !== undefined && hats[to] === undefined) hats[to] = hats[from];
    }
  } catch {
    hats = {};
  }
  return hats;
};
const keyOf = (name: string | null | undefined) => (name ?? "").trim().toLowerCase();

export function setAgentHat(name: string, hatId: string) {
  hats = { ...load(), [keyOf(name)]: hatId };
  try {
    window.localStorage.setItem(KEY, JSON.stringify(hats));
  } catch {
    // private mode: the pick lasts until reload
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useAgentHat = (name: string | null | undefined) =>
  useSyncExternalStore(
    subscribe,
    () => (typeof window === "undefined" ? "" : (load()[keyOf(name)] ?? "")),
    () => "",
  );
