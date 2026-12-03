/**
 * Only these agents read their replies aloud (AO, 3 Dec 2026: one voice for
 * everyone made the replies impossible to tell apart, so only รับงาน, now admin, speaks).
 * Matched on the agent id (Hermes profile) or its display name.
 */
const VOICE_AGENT_KEYS = new Set(["intake", "รับงาน", "admin"]);

export const agentSpeaksReplies = (
  agent: { agentId: string; name?: string | null } | undefined,
): boolean => {
  if (!agent) return false;
  const id = agent.agentId.trim().toLowerCase();
  const name = (agent.name ?? "").trim().toLowerCase();
  return VOICE_AGENT_KEYS.has(id) || VOICE_AGENT_KEYS.has(name);
};
