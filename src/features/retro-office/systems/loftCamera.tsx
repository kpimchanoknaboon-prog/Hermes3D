"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import * as THREE from "three";
import { toWorld } from "@/features/retro-office/core/geometry";
import { getLoftGroundY } from "@/features/retro-office/core/loftIsland";
import type { RenderAgent } from "@/features/retro-office/core/types";
import {
  computeOverviewCameraPosition,
  orthoZoomToDistance,
} from "@/features/retro-office/systems/cameraLighting";
import { SKY_CAMERA_TARGET, SKY_OVERVIEW_ZOOM } from "@/features/retro-office/core/skyStation";

/**
 * Loft camera shots (AO, 3 Dec 2026): keys 1-4 and a small button bar.
 *  1 Overview   the islands and the work island together
 *  2 Work       the work island: the 8 desks and who sits there
 *  3 Islands    the four cloud-station hills
 *  4 Orbit      a slow turn round the whole scene; any click or key stops it
 * Clicking an agent (or its chip in the top bar) eases the camera onto that
 * agent and keeps it in view as it walks; the wheel zooms the close-up, a
 * click or drag lets go.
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
  /** For "agent": the side the camera looks from, kept while it follows. */
  azimuth?: number;
} | null;

type Shot = { target: [number, number, number]; zoom: number };
type FixedShot = "overview" | "work" | "islands" | "right";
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
const SHOTS = SKELD_SHOTS;
/**
 * A clicked agent gets a close-up that follows it (AO, 5 Dec 2026): the
 * camera stands AGENT_DISTANCE from its visor (AGENT_LOOK_Y above its feet;
 * a crewmate is ~0.53 tall), AGENT_PITCH above level, from the side the
 * camera was already on.
 */
// AO 9 Dec 2026: 2.6 / 0.55 was so close the reply bubble ran off the
// screen; this far back the whole bubble over the head fits.
const AGENT_DISTANCE = 4.2;
const AGENT_LOOK_Y = 0.8;
const AGENT_PITCH = 0.6;
/** OrbitControls' usual nearest zoom; the close-up may come nearer. */
const ORBIT_MIN_DISTANCE = 4;
const AGENT_MIN_DISTANCE = 2.4;
/** The farthest the wheel takes the agent close-up. */
const AGENT_MAX_DISTANCE = 12;
/**
 * Smooth wheel zoom (AO, 9 Dec 2026: the zoom jumped in steps and the view
 * changed too suddenly to follow). Each wheel notch (~100) moves the distance
 * about 10%, and the camera glides there instead of jumping.
 */
const WHEEL_ZOOM_PER_UNIT = 0.001;
const WHEEL_MAX_STEP = 150;
const ZOOM_GLIDE = 8;
/** Camera moves (shots, following) glide at this rate (per second). */
const SHOT_GLIDE = 1.7;
/** After the mouse or wheel was used, a reply waits this long before taking the camera. */
const HANDS_OFF_MS = 8000;
let agentDistance = AGENT_DISTANCE;
let zoomGoal: number | null = null;
let lastUserCameraInput = 0;
/** True when AO moved the camera herself just now: leave it where it is. */
export const userIsMovingLoftCamera = () => Date.now() - lastUserCameraInput < HANDS_OFF_MS;
/** Distance (world) of the camera from a clicked place. */
const PLACE_DISTANCE = 9;
/** Orbit speed (radians per second). */
const ORBIT_SPEED = 0.12;

/**
 * The Skeld's rooms (world x/z of each middle), for the name at the bottom of
 * the screen (AO, 5 Dec 2026): the room nearest to where the camera looks.
 * Most come from core/skeld.ts; Weapons, O2 and the engines are fitted from
 * the game map's layout.
 */
const SKELD_ROOMS: Array<{ name: string; at: [number, number] }> = [
  { name: "โรงอาหาร", at: [0.87, -4.6] },
  { name: "ห้องอาวุธ", at: [7.9, -4.3] },
  { name: "ห้อง O2", at: [5.6, -1.4] },
  { name: "ห้องนำทาง", at: [13.0, -0.7] },
  { name: "ห้องโล่", at: [7.4, 4.5] },
  { name: "ห้องวิทยุ", at: [4.05, 7.0] },
  { name: "ห้องเก็บของ", at: [0.2, 4.6] },
  { name: "ห้องแอดมิน", at: [4.3, 1.0] },
  { name: "ห้องไฟฟ้า", at: [-4.4, 1.9] },
  { name: "ห้องพยาบาล", at: [-3.8, -1.0] },
  { name: "ห้องรักษาความปลอดภัย", at: [-7.9, -0.7] },
  { name: "เตาปฏิกรณ์", at: [-13.4, -0.6] },
  { name: "เครื่องยนต์บน", at: [-10.8, -3.8] },
  { name: "เครื่องยนต์ล่าง", at: [-10.8, 5.3] },
];
/** Farther than this from every room's middle: a hallway. */
const ROOM_REACH = 3.4;
/** The camera at least this share of the overview's distance: the whole ship. */
const WHOLE_SHIP_SHARE = 0.85;
/** Between this and WHOLE_SHIP_SHARE the view shows a wing of the ship. */
const WING_SHARE = 0.6;
/** How far from the middle (world x) the left and right wings start. */
const WING_X = 4;

function roomAt(x: number, z: number) {
  let best = "";
  let bestDistance = Infinity;
  for (const room of SKELD_ROOMS) {
    const distance = Math.hypot(room.at[0] - x, room.at[1] - z);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = room.name;
    }
  }
  return bestDistance <= ROOM_REACH ? best : "ทางเดิน";
}

let roomName = "ทั้งยาน";
const roomListeners = new Set<() => void>();
const subscribeRoom = (listener: () => void) => {
  roomListeners.add(listener);
  return () => roomListeners.delete(listener);
};
/** The room the camera looks at ("ทั้งยาน" when it shows the whole ship). */
export const useLoftRoomName = () => useSyncExternalStore(subscribeRoom, () => roomName, () => "ทั้งยาน");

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

type OrbitLike = { target: THREE.Vector3; update: () => void; minDistance: number };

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
  const disabledRef = useRef(disabled);
  useEffect(() => {
    disabledRef.current = disabled;
  }, [disabled]);

  useEffect(() => {
    // Using the mouse or wheel on the scene hands the camera back.
    const element = gl.domElement;
    const stop = () => {
      lastUserCameraInput = Date.now();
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
      const keys = ({ "1": "overview", "2": "work", "3": "islands", "4": "right", "5": "orbit" } as const);
      const shot = (keys as Record<string, LoftShot | undefined>)[event.key];
      if (shot) {
        setLoftShot(shot);
        return;
      }
      if (command?.shot === "orbit") clearShot();
    };
    const onWheel = (event: WheelEvent) => {
      if (disabledRef.current) return;
      event.preventDefault();
      lastUserCameraInput = Date.now();
      const unit = event.deltaMode === 1 ? 33 : event.deltaMode === 2 ? 100 : 1;
      const step = Math.max(-WHEEL_MAX_STEP, Math.min(WHEEL_MAX_STEP, event.deltaY * unit));
      const factor = Math.exp(step * WHEEL_ZOOM_PER_UNIT);
      if (command?.shot === "agent") {
        // Zooming while following changes how close it follows, without letting go.
        agentDistance = Math.max(AGENT_MIN_DISTANCE, Math.min(AGENT_MAX_DISTANCE, agentDistance * factor));
        return;
      }
      if (command) clearShot();
      const orbit = orbitRef.current as (OrbitLike & { maxDistance?: number }) | null;
      if (!orbit) return;
      const from = zoomGoal ?? camera.position.distanceTo(orbit.target);
      zoomGoal = Math.max(orbit.minDistance, Math.min(orbit.maxDistance ?? 65, from * factor));
    };
    element.addEventListener("pointerdown", stop);
    element.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("keydown", onKey);
    return () => {
      element.removeEventListener("pointerdown", stop);
      element.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKey);
    };
  }, [gl, camera, orbitRef]);

  useEffect(() => {
    if (disabled) clearShot();
  }, [disabled]);

  useFrame((state, delta) => {
    const current = command;
    const orbit = orbitRef.current;
    const { goalTarget, goalPosition, offset } = vectorsRef.current;
    if (orbit) {
      const overview = orthoZoomToDistance(SHOTS.overview.zoom, state.size.height, camera instanceof THREE.PerspectiveCamera ? camera.fov : 42);
      const share = camera.position.distanceTo(orbit.target) / overview;
      // Far out: the whole ship; half way: a wing of rooms; near: one room.
      const name =
        share > WHOLE_SHIP_SHARE
          ? "ทั้งยาน"
          : share > WING_SHARE
            ? orbit.target.x < -WING_X
              ? "ปีกซ้าย"
              : orbit.target.x > WING_X
                ? "ปีกขวา"
                : "ทั้งยาน"
            : roomAt(orbit.target.x, orbit.target.z);
      if (name !== roomName) {
        roomName = name;
        roomListeners.forEach((listener) => listener());
      }
    }
    if (orbit && current?.shot !== "agent") {
      lastView.target = [orbit.target.x, orbit.target.y, orbit.target.z];
      lastView.position = [camera.position.x, camera.position.y, camera.position.z];
    }
    if (orbit) {
      const nearest = current?.shot === "agent" && !disabled ? AGENT_MIN_DISTANCE : ORBIT_MIN_DISTANCE;
      // Let go of the close-up gently: the controls would snap straight out.
      orbit.minDistance =
        nearest < orbit.minDistance ? nearest : Math.min(nearest, Math.max(orbit.minDistance, camera.position.distanceTo(orbit.target)));
    }
    if (orbit && zoomGoal !== null) {
      if (current || disabled) {
        zoomGoal = null;
      } else {
        const now = camera.position.distanceTo(orbit.target);
        const next = now + (zoomGoal - now) * (1 - Math.exp(-Math.min(delta, 0.1) * ZOOM_GLIDE));
        offset.copy(camera.position).sub(orbit.target).setLength(next);
        camera.position.copy(orbit.target).add(offset);
        orbit.update();
        if (Math.abs(zoomGoal - next) < 0.02) zoomGoal = null;
      }
    }
    if (!current || !orbit || disabled) return;
    const ease = 1 - Math.exp(-Math.min(delta, 0.1) * SHOT_GLIDE);
    const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : 42;

    if (current.shot === "agent") {
      const agent = current.agentId ? agentLookupRef.current?.get(current.agentId) : undefined;
      if (!agent) {
        clearShot();
        return;
      }
      const [x, , z] = toWorld(agent.x, agent.y);
      goalTarget.set(x, getLoftGroundY(agent.x, agent.y) + AGENT_LOOK_Y, z);
      // Look from the side the camera already was on, and keep that side
      // (AO, 9 Dec 2026): turning with the crewmate as it walked swung the
      // whole view round every few steps.
      if (current.azimuth === undefined) {
        current.azimuth = Math.atan2(camera.position.x - orbit.target.x, camera.position.z - orbit.target.z);
      }
      const around = current.azimuth;
      const level = Math.cos(AGENT_PITCH) * agentDistance;
      offset.set(Math.sin(around) * level, Math.sin(AGENT_PITCH) * agentDistance, Math.cos(around) * level);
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

const BUTTONS: Array<{ key: string; shot: LoftShot; label: string; title: string }> = [
      { key: "1", shot: "overview", label: "ทั้งยาน", title: "ดูทั้งยาน" },
      { key: "2", shot: "work", label: "โรงอาหาร", title: "โต๊ะทำงานและโต๊ะประชุมฉุกเฉิน" },
      { key: "3", shot: "islands", label: "ปีกซ้าย", title: "Reactor, Electrical, MedBay" },
      { key: "4", shot: "right", label: "ปีกขวา", title: "Weapons, Navigation, Comms" },
      { key: "5", shot: "orbit", label: "หมุนรอบ", title: "หมุนกล้องช้าๆ รอบยาน (คลิกหรือกดปุ่มใดก็ได้เพื่อหยุด)" },
    ];

/**
 * Model credits (all CC-BY-4.0), folded into the bottom of the gear menu
 * (AO, 5 Dec 2026): they cluttered the bottom-left corner of the view.
 */
export function SkeldCredits() {
  const [open, setOpen] = useState(false);
  const link = "underline decoration-dotted decoration-white/30 hover:text-white";
  return (
    <div className="px-2.5 pb-1 pt-1">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between text-[11px] font-light text-white/40 hover:text-white/70"
      >
        เครดิตโมเดล 3D
        <span>{open ? "▴" : "▾"}</span>
      </button>
      {open ? (
        <div className="mt-1 space-y-0.5 text-[10px] font-light leading-snug text-white/45">
          {MODEL_CREDITS.map((credit) => (
            <div key={credit.href}>
              <a className={link} href={credit.href} target="_blank" rel="noreferrer">
                {credit.title}
              </a>{" "}
              by {credit.author}
            </div>
          ))}
          <a className={link} href="http://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">
            CC BY 4.0
          </a>
        </div>
      ) : null}
    </div>
  );
}

/** The CC-BY models: the map, the crewmate, and the symbols beside names (agentSymbols.tsx). */
const MODEL_CREDITS = [
  { title: "Among Us - Map 'The Skeld'", author: "Pablopcb", href: "https://sketchfab.com/3d-models/among-us-map-the-skeld-59a93886f9e74ff6836dff0c269da45f" },
  { title: "Among US [Red]", author: "YourBoy", href: "https://sketchfab.com/3d-models/among-us-red-a4a45370aeed4ec7ade18b4c9343a3d3" },
  { title: "Typing Bubble", author: "pravdin", href: "https://sketchfab.com/3d-models/typing-bubble-3d-icon-6e6cf244f7de45aea5054ef56079aada" },
  { title: "Cloudsculpt2", author: "curiositysphere", href: "https://sketchfab.com/3d-models/cloudsculpt2-2c6409c6f3db4c4a8fea3c6f1ef3d334" },
  { title: "thumb-up", author: "realvjy", href: "https://sketchfab.com/3d-models/thumb-upfbx-285868277013466ab0d6f50203bfaabd" },
  { title: "heart symbol 3d", author: "Victor.Alfonso.Ibarra.Ortega", href: "https://sketchfab.com/3d-models/heart-symbol-3d-3699450120eb4feca1b9f34583a2dddd" },
];

/**
 * The camera views as a list under the round map button (ship HUD, AO,
 * 5 Dec 2026). Keys 1-5 still work without opening it.
 */
export function LoftMapMenu({ onPick }: { onPick?: () => void }) {
  const active = useSyncExternalStore(subscribe, getShot, () => null);
  return (
    <div className="ship-panel ship-hud pointer-events-auto flex w-[150px] flex-col gap-1 p-1.5">
      {BUTTONS.map((button) => (
        <button
          key={button.key}
          type="button"
          title={`${button.title} (ปุ่ม ${button.key})`}
          onClick={() => {
            setLoftShot(button.shot);
            onPick?.();
          }}
          className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-[14px] font-normal transition-colors ${
            active === button.shot
              ? "bg-white text-[#15171b]"
              : "text-white/85 hover:bg-white/15 hover:text-white"
          }`}
        >
          {button.label}
          <span className="text-[11px] opacity-50">{button.key}</span>
        </button>
      ))}
    </div>
  );
}
