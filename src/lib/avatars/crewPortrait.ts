/**
 * A little crewmate head-and-shoulders in the agent's colour, drawn on a
 * 128px canvas. Shared by the Skeld chat bubble and the chat panel's avatar,
 * so the picture in the chat matches the agent's model (AO, 3 Dec 2026).
 */
const shadeOf = (colour: string, factor: number) => {
  const hex = colour.replace("#", "");
  const full = hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex.padEnd(6, "0");
  const channel = (index: number) =>
    Math.round(parseInt(full.slice(index, index + 2), 16) * factor)
      .toString(16)
      .padStart(2, "0");
  return `#${channel(0)}${channel(2)}${channel(4)}`;
};

export function drawCrewHead(ctx: CanvasRenderingContext2D, colour: string) {
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#000";
  ctx.lineJoin = "round";
  // backpack
  ctx.fillStyle = shadeOf(colour, 0.7);
  ctx.beginPath();
  ctx.roundRect(14, 50, 30, 62, 10);
  ctx.fill();
  ctx.stroke();
  // body: a dome cut off at the bottom of the frame
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.moveTo(30, 124);
  ctx.lineTo(30, 54);
  ctx.bezierCurveTo(30, 10, 104, 10, 104, 54);
  ctx.lineTo(104, 124);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // visor
  ctx.fillStyle = "#9cd3e2";
  ctx.beginPath();
  ctx.ellipse(80, 56, 30, 19, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.ellipse(86, 49, 13, 6, 0, 0, Math.PI * 2);
  ctx.fill();
}

const urlCache = new Map<string, string>();
/** The portrait on a soft dark round background, as a data URL (null on the server). */
export function crewPortraitDataUrl(colour: string): string | null {
  if (typeof document === "undefined") return null;
  const cached = urlCache.get(colour);
  if (cached) return cached;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#1d2026";
  ctx.fillRect(0, 0, 128, 128);
  ctx.save();
  ctx.translate(10, 14);
  ctx.scale(0.86, 0.86);
  drawCrewHead(ctx, colour);
  ctx.restore();
  const url = canvas.toDataURL("image/png");
  urlCache.set(colour, url);
  return url;
}
