"use client";

import { useSyncExternalStore } from "react";

/**
 * Small per-agent signals from hermes-agent that the office draws over the
 * agents (AO, 3 Dec 2026): the task checklist (todo tool), a heart when
 * someone says "good bot", and warnings (credits, model switch). The bridge
 * sends them as "office.todo", "office.reaction" and "office.notice".
 */

export type OfficeTodo = { content: string; status: string };
export type OfficeNotice = { text: string; level: string; until: number };

/** A finished checklist stays this long, then goes. */
const DONE_LINGER_MS = 5000;

const todos = new Map<string, OfficeTodo[]>();
const hearts = new Map<string, number>();
const notices = new Map<string, OfficeNotice>();
const tokensByAgent = new Map<string, number>();
const helpersByAgent = new Map<string, number>();
/** Agents at work on a job sent from another window (bridge "office.activity"). */
const workingElsewhere = new Set<string>();
let workingKey = "";
/** Agents with a run going from any window (bridge "office.thinking"). */
const thinkingElsewhere = new Set<string>();
let thinkingKey = "";
const timers = new Map<string, number>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

const later = (key: string, ms: number, run: () => void) => {
  const old = timers.get(key);
  if (old !== undefined) window.clearTimeout(old);
  timers.set(
    key,
    window.setTimeout(() => {
      timers.delete(key);
      run();
      emit();
    }, ms),
  );
};

const isOpen = (item: OfficeTodo) => item.status === "pending" || item.status === "in_progress";

type Frame = { event?: string; payload?: unknown };

/** Feed every gateway event frame here; anything else is ignored. */
export function handleOfficeSignal(frame: Frame) {
  const payload = (frame.payload ?? {}) as Record<string, unknown>;
  const agentId = typeof payload.agentId === "string" ? payload.agentId : "";
  if (!agentId) return;
  if (frame.event === "office.todo") {
    const items = (Array.isArray(payload.todos) ? payload.todos : []) as OfficeTodo[];
    if (items.length === 0) {
      todos.delete(agentId);
    } else {
      todos.set(agentId, items);
      if (!items.some(isOpen)) later(`todo:${agentId}`, DONE_LINGER_MS, () => todos.delete(agentId));
    }
    emit();
  } else if (frame.event === "office.reaction") {
    hearts.set(agentId, Date.now());
    emit();
  } else if (frame.event === "office.usage") {
    const tokens = typeof payload.tokens === "number" ? payload.tokens : 0;
    if (tokens > 0) tokensByAgent.set(agentId, tokens);
    emit();
  } else if (frame.event === "office.helpers") {
    const count = typeof payload.count === "number" ? payload.count : 0;
    if (count > 0) helpersByAgent.set(agentId, count);
    else helpersByAgent.delete(agentId);
    emit();
  } else if (frame.event === "office.activity") {
    if (payload.working === true) workingElsewhere.add(agentId);
    else workingElsewhere.delete(agentId);
    workingKey = [...workingElsewhere].sort().join("|");
    emit();
  } else if (frame.event === "office.thinking") {
    if (payload.thinking === true) thinkingElsewhere.add(agentId);
    else thinkingElsewhere.delete(agentId);
    thinkingKey = [...thinkingElsewhere].sort().join("|");
    emit();
  } else if (frame.event === "office.notice") {
    const ttl = typeof payload.ttlMs === "number" ? payload.ttlMs : 8000;
    notices.set(agentId, {
      text: typeof payload.text === "string" ? payload.text : "",
      level: typeof payload.level === "string" ? payload.level : "warn",
      until: Date.now() + ttl,
    });
    later(`notice:${agentId}`, ttl, () => notices.delete(agentId));
    emit();
  }
}

export const useOfficeTodos = (agentId: string) =>
  useSyncExternalStore(subscribe, () => todos.get(agentId) ?? null, () => null);

/** Time of the agent's latest heart, or 0. */
export const useOfficeHeartAt = (agentId: string) =>
  useSyncExternalStore(subscribe, () => hearts.get(agentId) ?? 0, () => 0);

/** Tokens the agent's latest reply used, or 0. */
export const useOfficeReplyTokens = (agentId: string) =>
  useSyncExternalStore(subscribe, () => tokensByAgent.get(agentId) ?? 0, () => 0);

/** How many helpers (subagents) the agent has at work. */
export const useOfficeHelpers = (agentId: string) =>
  useSyncExternalStore(subscribe, () => helpersByAgent.get(agentId) ?? 0, () => 0);

/** The agents at work from any window, "|"-joined (a stable string). */
export const useOfficeWorkingKey = () => useSyncExternalStore(subscribe, () => workingKey, () => "");

/** The agents with a run going (talk or work) from any window, "|"-joined. */
export const useOfficeThinkingKey = () => useSyncExternalStore(subscribe, () => thinkingKey, () => "");

export const useOfficeNotice = (agentId: string) =>
  useSyncExternalStore(subscribe, () => notices.get(agentId) ?? null, () => null);

/** For headless checks: window.__officeSignal({event, payload}). */
if (typeof window !== "undefined") {
  (window as unknown as { __officeSignal?: (frame: Frame) => void }).__officeSignal = handleOfficeSignal;
}
