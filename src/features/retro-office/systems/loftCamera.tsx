"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useSyncExternalStore, type RefObject } from "react";
import * as THREE from "three";
import { toWorld } from "@/features/retro-office/core/geometry";
import { LOFT_DECK_CENTER, LOFT_ISLANDS_CENTER } from "@/features/retro-office/core/loftDeck";
import { getLoftGroundY } from "@/features/retro-office/core/loftIsland";
import type { RenderAgent } from "@/features/retro-office/core/types";
import {
  computeOverviewCameraPosition,
  orthoZoomToDistance,
} from "@/features/retro-office/systems/cameraLighting";
import { LOFT_ISLAND_CAMERA_TARGET } from "@/features/retro-office/scene/environment";
import { IS_SKELD_STYLE, IS_SKY_STYLE } from "@/features/retro-office/core/officeStyle";
import {
  SKY_CAMERA_TARGET,
  SKY_MAIN_ISLAND_CENTER,
  SKY_MAIN_SHOT_Y,
  SKY_OVERVIEW_ZOOM,
  SKY_WORK_ISLAND_CENTER,
  SKY_WORK_SHOT_Y,
} from "@/features/retro-office/core/skyStation";

/**
 * Loft camera shots (AO, 3 Dec 2026): keys 1-4 and a small button bar.
 *  1 Overview   the islands and the work island together
 *  2 Work       the work island: the 8 desks and who sits there
 *  3 Islands    the four cloud-station hills
 *  4 Orbit      a slow turn round the whole scene; any click or key stops it
 * Clicking an agent (or its chip in the top bar) eases the camera onto that
 * agent and keeps it in view as it walks, until the mouse or wheel is used.
 */

export type LoftShot = "overview" | "work" | "islands" | "right" | "orbit" | "agent" | "place" | "view";

type Command = {
  shot: LoftShot;
  agentId?: string;
  /** For "place": what was clicked and where to look (world). */
  placeId?: string;
  point?: [number, number, number];
  /** For "view": the camera position to go back to (world). */
  position?: [number, number, number];
  settled?: boolean;
} | null;

/** Overview zoom: also the scene's starting camera (RetroOffice3D). */
export const LOFT_OVERVIEW_ZOOM = 27;

type Shot = { target: [number, number, number]; zoom: number };
type FixedShot = "overview" | "work" | "islands" | "right";
const LOFT_SHOTS: Record<FixedShot, Shot> = {
  overview: { target: LOFT_ISLAND_CAMERA_TARGET, zoom: LOFT_OVERVIEW_ZOOM },
  work: { target: [LOFT_DECK_CENTER[0], 0.4, LOFT_DECK_CENTER[1]], zoom: 50 },
  islands: { target: [LOFT_ISLANDS_CENTER[0] + 0.6, -0.8, LOFT_ISLANDS_CENTER[1] - 0.6], zoom: 37 },
  right: { target: LOFT_ISLAND_CAMERA_TARGET, zoom: LOFT_OVERVIEW_ZOOM },
};
/** Sky Station: the same keys; "islands" is the main island (hill_1). */
const SKY_SHOTS: Record<FixedShot, Shot> = {
  overview: { target: SKY_CAMERA_TARGET, zoom: SKY_OVERVIEW_ZOOM },
  work: { target: [SKY_WORK_ISLAND_CENTER[0], SKY_WORK_SHOT_Y, SKY_WORK_ISLAND_CENTER[1]], zoom: 46 },
  islands: { target: [SKY_MAIN_ISLAND_CENTER[0], SKY_MAIN_SHOT_Y, SKY_MAIN_ISLAND_CENTER[1]], zoom: 44 },
  right: { target: SKY_CAMERA_TARGET, zoom: SKY_OVERVIEW_ZOOM },
};
/**
 * The Skeld (AO, 3 Dec 2026): 1 the whole ship, 2 the Cafeteria desks and
 * emergency table, 3 the left wing (Reactor, Electrical, MedBay), 4 the right
 * wing (Weapons, Navigation, Comms); orbit moves to 5.
 */
const SKELD_SHOTS: Record<FixedShot, Shot> = {
  overview: { target: SKY_CAMERA_TARGET, zoom: SKY_OVERVIEW_ZOOM },
  work: { target: [0.87, 0, -4.9], zoom: 58 },
  islands: { target: [-8.4, 0, 0.4], zoom: 44 },
  right: { target: [8.6, 0, 0.4], zoom: 42 },
};
const SHOTS = IS_SKELD_STYLE ? SKELD_SHOTS : IS_SKY_STYLE ? SKY_SHOTS : LOFT_SHOTS;
/** Distance (world) of the camera from a followed agent. */
const AGENT_DISTANCE = 10;
/** Distance (world) of the camera from a clicked place. */
const PLACE_DISTANCE = 9;
/** Orbit speed (radians per second). */
const ORBIT_SPEED = 0.12;

let command: Command = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

export function setLoftShot(shot: LoftShot, agentId?: string) {
  command = { shot, agentId };
  emit();
}
const clearShot = () => {
  if (command === null) return;
  command = null;
  emit();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const getShot = () => command?.shot ?? null;
const getFollowedAgentId = () =>
  command?.shot === "agent" ? (command.agentId ?? null) : null;
const getFocusedPlaceId = () =>
  command?.shot === "place" ? (command.placeId ?? null) : null;

/** Ease the camera onto a clicked place (Sky Station equipment or desk). */
export function focusLoftPlace(placeId: string, point: [number, number, number]) {
  command = { shot: "place", placeId, point };
  emit();
}

/** The place the camera is looking at after a click, or null. */
export const useLoftFocusedPlaceId = () =>
  useSyncExternalStore(subscribe, getFocusedPlaceId, () => null);

/** The last camera view that was not following an agent (world). */
const lastView: { target: [number, number, number]; position: [number, number, number] } | { target: null; position: null } = {
  target: null,
  position: null,
};
let savedView: { target: [number, number, number]; position: [number, number, number] } | null = null;

/**
 * Follow a replying agent, keeping the view from before so
 * returnToSavedLoftView() can go back to it (AO, 3 Dec 2026: going back to
 * the far overview looked odd).
 */
export function followLoftAgentFromView(agentId: string) {
  // Already following (one reply after another): keep the first view.
  if (!(command?.shot === "agent" && savedView) && lastView.target && lastView.position) {
    savedView = { target: [...lastView.target], position: [...lastView.position] };
  }
  setLoftShot("agent", agentId);
}

/** Ease back to the view saved by followLoftAgentFromView, or the overview. */
export function returnToSavedLoftView() {
  const view = savedView;
  savedView = null;
  if (!view) {
    setLoftShot("overview");
    return;
  }
  command = { shot: "view", point: view.target, position: view.position };
  emit();
}

/** The agent the camera is following right now (outside React), or null. */
export const getLoftFollowedAgentId = () => getFollowedAgentId();

/** The agent the camera is following after a click, or null. */
export const useLoftFollowedAgentId = () =>
  useSyncExternalStore(subscribe, getFollowedAgentId, () => null);

/** Stop following the agent and go back to the overview. */
export const stopLoftFollow = () => setLoftShot("overview");

type OrbitLike = { target: THREE.Vector3; update: () => void };

const isTyping = () => {
  const element = document.activeElement as HTMLElement | null;
  if (!element) return false;
  return (
    element.tagName === "INPUT" ||
    element.tagName === "TEXTAREA" ||
    element.tagName === "SELECT" ||
    element.isContentEditable
  );
};

/** Inside the Canvas: moves the camera for the current shot. */
export function LoftCameraDirector({
  orbitRef,
  agentLookupRef,
  disabled,
}: {
  orbitRef: RefObject<OrbitLike | null>;
  agentLookupRef: RefObject<Map<string, RenderAgent>>;
  /** True while the follow cam or an editor owns the camera. */
  disabled: boolean;
}) {
  const { camera, gl } = useThree();
  const vectorsRef = useRef({
    goalTarget: new THREE.Vector3(),
    goalPosition: new THREE.Vector3(),
    offset: new THREE.Vector3(),
  });

  useEffect(() => {
    // Using the mouse or wheel on the scene hands the camera back.
    const element = gl.domElement;
    const stop = () => {
      if (
        command &&
        (command.shot === "orbit" ||
          command.shot === "agent" ||
          command.shot === "place" ||
          !command.settled)
      ) {
        clearShot();
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey || isTyping()) return;
      const keys = IS_SKELD_STYLE
        ? ({ "1": "overview", "2": "work", "3": "islands", "4": "right", "5": "orbit" } as const)
        : ({ "1": "overview", "2": "work", "3": "islands", "4": "orbit" } as const);
      const shot = (keys as Record<string, LoftShot | undefined>)[event.key];
      if (shot) {
        setLoftShot(shot);
        return;
      }
      if (command?.shot === "orbit") clearShot();
    };
    element.addEventListener("pointerdown", stop);
    element.addEventListener("wheel", stop, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      element.removeEventListener("pointerdown", stop);
      element.removeEventListener("wheel", stop);
      window.removeEventListener("keydown", onKey);
    };
  }, [gl]);

  useEffect(() => {
    if (disabled) clearShot();
  }, [disabled]);

  useFrame((state, delta) => {
    const current = command;
    const orbit = orbitRef.current;
    const { goalTarget, goalPosition, offset } = vectorsRef.current;
    if (orbit && current?.shot !== "agent") {
      lastView.target = [orbit.target.x, orbit.target.y, orbit.target.z];
      lastView.position = [camera.position.x, camera.position.y, camera.position.z];
    }
    if (!current || !orbit || disabled) return;
    const ease = 1 - Math.exp(-Math.min(delta, 0.1) * 2.6);
    const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : 42;

    if (current.shot === "agent") {
      const agent = current.agentId ? agentLookupRef.current?.get(current.agentId) : undefined;
      if (!agent) {
        clearShot();
        return;
      }
      const [x, , z] = toWorld(agent.x, agent.y);
      goalTarget.set(x, getLoftGroundY(agent.x, agent.y) + 1.1, z);
      // Keep looking from the side the camera is on, a little above.
      offset.copy(camera.position).sub(orbit.target);
      offset.y = Math.max(offset.y, offset.length() * 0.55);
      offset.setLength(AGENT_DISTANCE);
      goalPosition.copy(goalTarget).add(offset);
    } else if (current.shot === "view") {
      if (!current.point || !current.position) {
        clearShot();
        return;
      }
      goalTarget.set(...current.point);
      goalPosition.set(...current.position);
    } else if (current.shot === "place") {
      if (!current.point) {
        clearShot();
        return;
      }
      goalTarget.set(...current.point);
      offset.copy(camera.position).sub(orbit.target);
      offset.y = Math.max(offset.y, offset.length() * 0.55);
      offset.setLength(PLACE_DISTANCE);
      goalPosition.copy(goalTarget).add(offset);
    } else if (current.shot === "orbit") {
      const shot = SHOTS.overview;
      goalTarget.set(...shot.target);
      const start = computeOverviewCameraPosition(shot.target, shot.zoom);
      offset.set(start[0] - shot.target[0], start[1] - shot.target[1], start[2] - shot.target[2]);
      const radius = Math.hypot(offset.x, offset.z);
      const angle =
        Math.atan2(camera.position.x - orbit.target.x, camera.position.z - orbit.target.z) +
        delta * ORBIT_SPEED;
      goalPosition.set(
        goalTarget.x + Math.sin(angle) * radius,
        goalTarget.y + offset.y,
        goalTarget.z + Math.cos(angle) * radius,
      );
    } else {
      const shot = SHOTS[current.shot];
      goalTarget.set(...shot.target);
      const start = computeOverviewCameraPosition(shot.target, shot.zoom);
      offset.set(start[0] - shot.target[0], start[1] - shot.target[1], start[2] - shot.target[2]);
      offset.setLength(orthoZoomToDistance(shot.zoom, state.size.height, fov));
      goalPosition.copy(goalTarget).add(offset);
    }

    camera.position.lerp(goalPosition, current.shot === "orbit" ? Math.max(ease, 0.5) : ease);
    orbit.target.lerp(goalTarget, ease);
    orbit.update();

    if (
      current.shot !== "agent" &&
      current.shot !== "place" &&
      current.shot !== "orbit" &&
      camera.position.distanceTo(goalPosition) < 0.05 &&
      orbit.target.distanceTo(goalTarget) < 0.05
    ) {
      // Arrived: free the camera for the mouse again.
      clearShot();
    }
  });

  return null;
}

const BUTTONS: Array<{ key: string; shot: LoftShot; label: string; title: string }> = IS_SKELD_STYLE
  ? [
      { key: "1", shot: "overview", label: "Ship", title: "The whole ship" },
      { key: "2", shot: "work", label: "Cafeteria", title: "The desks and the emergency table" },
      { key: "3", shot: "islands", label: "Left wing", title: "Reactor, Electrical and MedBay" },
      { key: "4", shot: "right", label: "Right wing", title: "Weapons, Navigation and Comms" },
      { key: "5", shot: "orbit", label: "Orbit", title: "Slow turn round the ship (click or any key stops it)" },
    ]
  : [
      { key: "1", shot: "overview", label: "Overview", title: "All islands and the work island" },
      { key: "2", shot: "work", label: "Work", title: "The work island and its desks" },
      IS_SKY_STYLE
        ? { key: "3", shot: "islands", label: "Main island", title: "The main island across the bridge" }
        : { key: "3", shot: "islands", label: "Islands", title: "The four cloud-station islands" },
      { key: "4", shot: "orbit", label: "Orbit", title: "Slow turn round the scene (click or any key stops it)" },
    ];

/** Model credits, shown only in the Skeld style (both models are CC-BY-4.0). */
export function SkeldCredits() {
  return (
    <div className="pointer-events-auto absolute bottom-2 left-1/2 z-20 -translate-x-1/2 rounded-md bg-black/40 px-2.5 py-1 font-mono text-[9px] tracking-wide text-slate-300/70 backdrop-blur-sm">
      3D: &quot;Among Us - Map &apos;The Skeld&apos;&quot; by{" "}
      <a className="underline decoration-dotted hover:text-slate-100" href="https://sketchfab.com/3d-models/among-us-map-the-skeld-59a93886f9e74ff6836dff0c269da45f" target="_blank" rel="noreferrer">Pablopcb</a>
      {" · "}&quot;Among US [Red]&quot; by{" "}
      <a className="underline decoration-dotted hover:text-slate-100" href="https://sketchfab.com/3d-models/among-us-red-a4a45370aeed4ec7ade18b4c9343a3d3" target="_blank" rel="noreferrer">YourBoy</a>
      {" · "}
      <a className="underline decoration-dotted hover:text-slate-100" href="http://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>
    </div>
  );
}

/** The small camera bar (outside the Canvas), bottom right above the chat button. */
export function LoftCameraBar() {
  const active = useSyncExternalStore(subscribe, getShot, () => null);
  return (
    <div className="pointer-events-auto absolute bottom-[64px] right-4 z-20 flex items-center gap-1 rounded-xl border border-amber-900/30 bg-[#120e08]/80 p-1 shadow-lg backdrop-blur-sm">
      {BUTTONS.map((button) => (
        <button
          key={button.key}
          type="button"
          title={`${button.title} (key ${button.key})`}
          onClick={() => setLoftShot(button.shot)}
          className={`flex items-center gap-1 rounded-lg border px-2 py-1 font-mono text-[10px] uppercase tracking-[0.12em] transition-colors ${
            active === button.shot
              ? "border-amber-200/40 bg-amber-100/10 text-amber-100"
              : "border-transparent text-amber-200/60 hover:border-amber-500/30 hover:text-amber-100"
          }`}
        >
          <span className="rounded bg-amber-900/40 px-1 text-[9px] text-amber-300/90">{button.key}</span>
          {button.label}
        </button>
      ))}
    </div>
  );
}
