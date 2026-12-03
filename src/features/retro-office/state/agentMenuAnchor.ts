/**
 * Where the agent with the open action menu is on screen (CSS px), written
 * every frame by that agent (agents.tsx) so the menu rides along with it
 * (AO, 3 Dec 2026). id null = no menu open.
 */
export const agentMenuAnchor: { id: string | null; x: number; y: number; ok: boolean } = {
  id: null,
  x: 0,
  y: 0,
  ok: false,
};
