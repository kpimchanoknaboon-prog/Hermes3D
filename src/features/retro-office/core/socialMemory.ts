/**
 * Who talked to whom, and when (AO, 9 Dec 2026: "they keep stopping to chat
 * with the same person"). Chat circles and bump-chats both check it, so a
 * pair that just talked walks on instead of stopping again.
 */

/** A pair that talked this recently will not stop to chat again. */
export const RECENT_TALK_MS = 3 * 60_000;

const lastTalkByPair = new Map<string, number>();

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function noteTalked(ids: string[], now: number): void {
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      lastTalkByPair.set(pairKey(ids[i], ids[j]), now);
    }
  }
}

export function talkedRecently(a: string, b: string, now: number): boolean {
  const at = lastTalkByPair.get(pairKey(a, b));
  return at !== undefined && now - at < RECENT_TALK_MS;
}

/** True when the group has at least one pair that has not talked lately. */
export function hasFreshPair(ids: string[], now: number): boolean {
  for (let i = 0; i < ids.length; i += 1) {
    for (let j = i + 1; j < ids.length; j += 1) {
      if (!talkedRecently(ids[i], ids[j], now)) return true;
    }
  }
  return false;
}
