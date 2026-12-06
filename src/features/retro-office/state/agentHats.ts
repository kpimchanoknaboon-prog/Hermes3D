"use client";

import { useSyncExternalStore } from "react";
import { withAssetVersion } from "../core/assetVersion";

/**
 * The hat and outfit each crewmate wears in the Skeld, picked in the agent's
 * menu and kept in this browser (localStorage).
 *
 * The first hats (AO, 3 Dec 2026) are meshes "hat_<id>" inside crewmate2.glb
 * (blender/crewmate2_build.py). The "pack" hats and the outfits (AO, 5 Dec
 * 2026) come from an asset pack the owner bought: they are only in
 * crewmate-wardrobe.glb (blender/crewmate_wardrobe_build.py), which is kept
 * out of the repository. Without that file they are not offered.
 */

export type WardrobeItem = { id: string; label: string; pack?: boolean };

export const AGENT_HATS: WardrobeItem[] = [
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
  { id: "p5", label: "หมวกทรงสูง", pack: true },
  { id: "p2", label: "หมวกคาวบอย", pack: true },
  { id: "p1", label: "หมวกอวกาศ", pack: true },
  { id: "p17", label: "หมวกอัศวิน", pack: true },
  { id: "p11", label: "หมวกเอลฟ์", pack: true },
  { id: "p7", label: "หมวกเบเร่ต์", pack: true },
  { id: "p19", label: "หมวกกันหนาว", pack: true },
  { id: "p6", label: "หมวกฟาง", pack: true },
  { id: "p12", label: "หมวกครีม", pack: true },
  { id: "p8", label: "มงกุฎทอง", pack: true },
  { id: "p9", label: "มงกุฎคริสตัล", pack: true },
  { id: "p18", label: "คริสตัลน้ำแข็ง", pack: true },
  { id: "p15", label: "แว่นดำน้ำ", pack: true },
  { id: "p20", label: "ไฟคาดหัว", pack: true },
  { id: "p4", label: "ปลาหมึกเขียว", pack: true },
  { id: "p16", label: "ไข่ดาวจิ๋ว", pack: true },
  { id: "p14", label: "เสาอากาศจิ๋ว", pack: true },
  { id: "p13", label: "ที่ปั๊มแดง", pack: true },
  { id: "p3", label: "อึ", pack: true },
];

export const AGENT_OUTFITS: WardrobeItem[] = [
  { id: "", label: "ไม่ใส่" },
  { id: "suit", label: "ชุดสูท", pack: true },
  { id: "flashy", label: "ชุดหรู", pack: true },
  { id: "police", label: "ชุดตำรวจ", pack: true },
  { id: "officer", label: "ชุดทหาร", pack: true },
  { id: "guard", label: "ชุดยาม", pack: true },
  { id: "pilot", label: "ชุดนักบิน", pack: true },
  { id: "scientist", label: "ชุดนักวิทย์", pack: true },
  { id: "mechanic", label: "ชุดช่าง", pack: true },
];

/** The crewmate model with the pack's hats and outfits (not in the repository). */
export const WARDROBE_FILE = "crewmate-wardrobe.glb";
const WARDROBE_URL = "/office-assets/models/characters/" + WARDROBE_FILE;

let wardrobe: boolean | null = null;
let wardrobeCheck: Promise<boolean> | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

/** Whether this server has the wardrobe model (asked once per page load). */
export const checkWardrobe = (): Promise<boolean> => {
  if (!wardrobeCheck) {
    wardrobeCheck = fetch(withAssetVersion(WARDROBE_URL), { method: "HEAD" })
      .then((response) => response.ok)
      .catch(() => false)
      .then((ok) => {
        wardrobe = ok;
        notify();
        return ok;
      });
  }
  return wardrobeCheck;
};

/** True once the wardrobe model is known to be there (false while asking). */
export const useWardrobeReady = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      void checkWardrobe();
      return () => listeners.delete(listener);
    },
    () => wardrobe === true,
    () => false,
  );

/** The items this page can show: the pack's only with the wardrobe model. */
export const offered = (items: WardrobeItem[], ready: boolean) =>
  ready ? items : items.filter((item) => !item.pack);

const keyOf = (name: string | null | undefined) => (name ?? "").trim().toLowerCase();

function pickStore(storageKey: string, migrate?: (picks: Record<string, string>) => void) {
  let picks: Record<string, string> | null = null;
  const load = () => {
    if (picks) return picks;
    try {
      picks = JSON.parse(window.localStorage.getItem(storageKey) ?? "{}") as Record<string, string>;
      migrate?.(picks);
    } catch {
      picks = {};
    }
    return picks;
  };
  const set = (name: string, id: string) => {
    picks = { ...load(), [keyOf(name)]: id };
    try {
      window.localStorage.setItem(storageKey, JSON.stringify(picks));
    } catch {
      // private mode: the pick lasts until reload
    }
    notify();
  };
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const useStoredPick = (name: string | null | undefined) =>
    useSyncExternalStore(
      subscribe,
      () => (typeof window === "undefined" ? "" : (load()[keyOf(name)] ?? "")),
      () => "",
    );
  return { set, useStoredPick };
}

const hats = pickStore("hermes3d.agentHats", (picks) => {
  // Renamed 3 Dec 2026: ช่างซ่อม -> dev, รับงาน -> admin.
  for (const [from, to] of [["ช่างซ่อม", "dev"], ["รับงาน", "admin"]]) {
    if (picks[from] !== undefined && picks[to] === undefined) picks[to] = picks[from];
  }
});
const outfits = pickStore("hermes3d.agentOutfits");

export const setAgentHat = hats.set;
export const useAgentHat = hats.useStoredPick;
export const setAgentOutfit = outfits.set;
export const useAgentOutfit = outfits.useStoredPick;
