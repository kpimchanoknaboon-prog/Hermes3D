"use client";

import { useSyncExternalStore } from "react";

/**
 * The on-screen buttons sit behind one "เมนู" button (AO, 3 Dec 2026: too
 * many buttons, she kept pressing the wrong one). `menuOpen` is shared by the
 * 3D office (its toolbar, camera presets) and the office screen (the HQ side
 * tabs). The event console is off unless she turns it on in the menu; that
 * choice is kept in this browser.
 */

const CONSOLE_KEY = "hermes3d.eventConsole";
let menuOpen = false;
let consoleShown: boolean | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function setHudMenuOpen(open: boolean) {
  menuOpen = open;
  emit();
}
export const useHudMenuOpen = () =>
  useSyncExternalStore(subscribe, () => menuOpen, () => false);

const readConsole = () => {
  if (consoleShown === null) {
    try {
      consoleShown = window.localStorage.getItem(CONSOLE_KEY) === "1";
    } catch {
      consoleShown = false;
    }
  }
  return consoleShown;
};
export function setEventConsoleShown(shown: boolean) {
  consoleShown = shown;
  try {
    window.localStorage.setItem(CONSOLE_KEY, shown ? "1" : "0");
  } catch {
    // private mode: lasts until reload
  }
  emit();
}
export const useEventConsoleShown = () =>
  useSyncExternalStore(subscribe, readConsole, () => false);

/** Menu rows that open panels owned by the office screen (HQ, skills, stats). */
export type HudPanel = "hq" | "marketplace" | "analytics";
const panelListeners = new Set<(panel: HudPanel) => void>();
export function requestHudPanel(panel: HudPanel) {
  setHudMenuOpen(false);
  panelListeners.forEach((listener) => listener(panel));
}
export function onHudPanelRequest(listener: (panel: HudPanel) => void) {
  panelListeners.add(listener);
  return () => {
    panelListeners.delete(listener);
  };
}
